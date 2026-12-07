/**
 * Remote MCP server (Streamable HTTP, stateless) at `POST /api/mcp`, read-only
 * access to one configured account's training data for an AI assistant.
 *
 * Auth: an OAuth access token (server/oauth.ts) scopes everything to the
 * account that granted it; the owner's static `Authorization: Bearer
 * <MCP_TOKEN>` (constant-time compare) maps to `MCP_USER_ID`. Anything else is
 * 401 with `WWW-Authenticate: Bearer resource_metadata=...` (RFC 9728).
 * Output is compact Markdown (no ids) to keep token use low.
 */
import type { Client } from '@libsql/client';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

import { addDays, DATE_RE } from './analytics/dates.ts';
import { getGoal, goalHistory } from './analytics/goals.ts';
import {
  diaryMarkdown,
  healthWorkoutsMarkdown,
  stepsMarkdown,
  weightMarkdown,
} from './health/markdown.ts';
import { MCP_SCOPE, resourceMetadataUrl, verifyAccessToken } from './oauth.ts';
import { createRateLimiter, rateLimitMiddleware } from './rate-limit.ts';
import { getDiary, getSettings, listPeople } from './repository.ts';
import { listExercises, listHiddenExerciseIds } from './training/exercises.ts';
import { exportWorkoutsMarkdown } from './training/workoutExport.ts';

const MIN_TOKEN_LENGTH = 24;

const sha256 = (value: string) => createHash('sha256').update(value).digest();

const bearerOf = (header: string | undefined): string | null =>
  /^Bearer\s+(.+)$/i.exec(header ?? '')?.[1].trim() || null;

/** Constant-time check of a bearer token against the owner's `MCP_TOKEN`. */
const isOwnerToken = (token: string): boolean => {
  const expected = process.env.MCP_TOKEN?.trim() ?? '';
  if (expected.length < MIN_TOKEN_LENGTH) {
    return false;
  }

  return timingSafeEqual(sha256(token), sha256(expected));
};

const today = (): string =>
  new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });

const dateArg = z.string().regex(DATE_RE, 'YYYY-MM-DD');

const text = (value: string) => ({
  content: [{ type: 'text' as const, text: value }],
});

const num = (value: number | null | undefined, digits = 1): string =>
  value === null || value === undefined
    ? '?'
    : String(Math.round(value * 10 ** digits) / 10 ** digits);

/** "2000 kcal, P150 F70 C200", skipping unset values; null when all unset. */
const goalText = (goal: {
  kcal: number | null;
  protein: number | null;
  fat: number | null;
  carbs: number | null;
}): string | null => {
  const parts = [
    goal.kcal !== null ? `${num(goal.kcal, 0)} kcal` : '',
    [
      goal.protein !== null ? `P${num(goal.protein, 0)}` : '',
      goal.fat !== null ? `F${num(goal.fat, 0)}` : '',
      goal.carbs !== null ? `C${num(goal.carbs, 0)}` : '',
    ]
      .filter(Boolean)
      .join(' '),
  ].filter(Boolean);

  return parts.length ? parts.join(', ') : null;
};

const ageFromBirthDate = (birthDate: string | null): number | null => {
  if (!birthDate || !DATE_RE.test(birthDate)) {
    return null;
  }
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [ty, tm, td] = today().split('-').map(Number);

  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
};

const buildServer = (client: Client, userId: string): McpServer => {
  const personOf = async (): Promise<string> => {
    const people = await listPeople(client, userId);
    const person = people.find((item) => item.isOwner) ?? people[0];
    if (!person) {
      throw new Error('No profile configured');
    }

    return person.id;
  };

  const server = new McpServer({ name: 'preworkout', version: '1.0.0' });
  const readOnly = { readOnlyHint: true, openWorldHint: false };

  server.registerTool(
    'get_workouts',
    {
      description:
        'Workout log as compact Markdown, newest first (one line per exercise, sets collapsed, e.g. "Pull-up: 8×25kg, 6×25kg"). Exercise names are exact library names: call list_exercises with names=[...] for muscles, equipment, difficulty and progressions. Includes workout notes (under the heading), exercise notes (after —), per-set notes in quotes, RPE/RIR, rest, assistance, attempts, supersets and session blocks. Followed by a section "Aktywności z Apple Health": workouts recorded by other apps (running, cycling, Apple Watch...) with duration, distance, pace, active kcal, heart rate (avg/max/min), elevation and source app; range = from..to, or the last 30 days when from is omitted. PreWorkout workouts mirrored to Health are not listed twice. Dates are YYYY-MM-DD.',
      inputSchema: {
        from: dateArg.optional().describe('Start date, inclusive'),
        to: dateArg.optional().describe('End date, inclusive'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe('Max workouts (default 20)'),
        includeHealth: z
          .boolean()
          .optional()
          .describe(
            'Append activities recorded by other apps via Apple Health (default true)',
          ),
      },
      annotations: readOnly,
    },
    async ({ from, to, limit, includeHealth }) => {
      const personId = await personOf();
      const log = await exportWorkoutsMarkdown(
        client,
        personId,
        from ?? null,
        to ?? null,
        limit ?? 20,
      );
      if (includeHealth === false) {
        return text(log);
      }
      const end = to ?? today();

      return text(
        `${log}\n\n${await healthWorkoutsMarkdown(client, personId, from ?? addDays(end, -29), end)}`,
      );
    },
  );

  server.registerTool(
    'get_diary',
    {
      description:
        'Nutrition diary per day: kcal and protein/fat/carbs totals entered in PreWorkout, nutrition logged in other apps via Apple Health (marked "Health", "≠ app" when kcal differ), every body-weight reading of the day with its source (app / Health + source app, time when known) and the Apple Health step count. Ends with averages. Default range: last 14 days.',
      inputSchema: {
        from: dateArg.optional().describe('Start date, inclusive'),
        to: dateArg.optional().describe('End date, inclusive'),
      },
      annotations: readOnly,
    },
    async ({ from, to }) => {
      const end = to ?? today();
      const personId = await personOf();

      return text(
        await diaryMarkdown(
          client,
          personId,
          await getDiary(client, personId),
          from ?? addDays(end, -13),
          end,
        ),
      );
    },
  );

  server.registerTool(
    'get_weight',
    {
      description:
        'Every body-weight reading (kg) with its source: "app" = entered in PreWorkout, "Health" = Apple Health with the source app and time (several readings per day are all listed). Summary (first, last, change, min, max, mean) uses one value per day: the app entry, otherwise the last Health reading. Default range: last 90 days.',
      inputSchema: {
        from: dateArg.optional().describe('Start date, inclusive'),
        to: dateArg.optional().describe('End date, inclusive'),
      },
      annotations: readOnly,
    },
    async ({ from, to }) => {
      const end = to ?? today();
      const personId = await personOf();

      return text(
        await weightMarkdown(
          client,
          personId,
          await getDiary(client, personId),
          from ?? addDays(end, -89),
          end,
        ),
      );
    },
  );

  server.registerTool(
    'get_steps',
    {
      description:
        'Daily step counts from Apple Health (de-duplicated iPhone + Apple Watch) with average, total, max and min; set hourly=true for the per-hour breakdown. Default range: last 14 days.',
      inputSchema: {
        from: dateArg.optional().describe('Start date, inclusive'),
        to: dateArg.optional().describe('End date, inclusive'),
        hourly: z
          .boolean()
          .optional()
          .describe('Include steps per hour (default false)'),
      },
      annotations: readOnly,
    },
    async ({ from, to, hourly }) => {
      const end = to ?? today();

      return text(
        await stepsMarkdown(
          client,
          await personOf(),
          from ?? addDays(end, -13),
          end,
          hourly ?? false,
        ),
      );
    },
  );

  server.registerTool(
    'get_goals',
    {
      description:
        'Daily calorie/macro targets (with recent changes) and profile basics: name, height, sex, age (from birth date), activity factor. Body weight is not here: use get_weight.',
      annotations: readOnly,
    },
    async () => {
      const personId = await personOf();
      const goal = await getGoal(client, personId);
      const settings = await getSettings(client, personId);
      const lines = ['# Cele i profil'];
      const current = goal ? goalText(goal) : null;
      lines.push(
        current
          ? `Cel dzienny: ${current} (od ${goal?.updatedAt.slice(0, 10)})`
          : 'Cel dzienny: nie ustawiony',
      );
      const history = (await goalHistory(client, personId)).slice(-5);
      if (history.length > 1) {
        lines.push('Zmiany celu:');
        for (const item of history) {
          lines.push(
            `- od ${item.validFrom}: ${goalText(item) ?? 'cel usunięty'}`,
          );
        }
      }
      if (settings) {
        const age =
          ageFromBirthDate(settings.birthDate) ?? (settings.age || '?');
        const parts = [
          [settings.name, settings.lastName].filter(Boolean).join(' '),
          settings.height ? `wzrost ${settings.height} cm` : '',
          settings.sex ? `płeć ${settings.sex}` : '',
          `wiek ${age}`,
          settings.birthDate ? `ur. ${settings.birthDate}` : '',
          settings.activity ? `aktywność ×${settings.activity}` : '',
        ].filter(Boolean);
        lines.push(`Profil: ${parts.join(', ')}`);
      }

      return text(lines.join('\n'));
    },
  );

  server.registerTool(
    'list_exercises',
    {
      description:
        'Exercise library details: modality/category, measurement, primary and secondary muscles, equipment, difficulty, family, easier/harder progression, variants, custom/hidden/archived flags; optional description. Use `names` with the exact exercise names from get_workouts (a combo "A + B" is separate exercises A and B) to look up the exercises of a workout. Or filter the library with `query`.',
      inputSchema: {
        names: z
          .array(z.string().min(1).max(120))
          .max(40)
          .optional()
          .describe(
            'Exact exercise names or aliases (case-insensitive), e.g. the names shown in get_workouts. Archived exercises are included.',
          ),
        query: z
          .string()
          .max(80)
          .optional()
          .describe('Case-insensitive filter on name, alias, muscle, category'),
        details: z
          .boolean()
          .optional()
          .describe('Include the description (longer output)'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe('Max rows (default 30)'),
      },
      annotations: readOnly,
    },
    async ({ names, query, details, limit }) => {
      const all = await listExercises(client, userId);
      const byId = new Map(all.map((exercise) => [exercise.id, exercise]));
      const hidden = new Set(await listHiddenExerciseIds(client, userId));
      const key = (value: string) => value.trim().toLowerCase();
      let matches: typeof all;
      const missing: string[] = [];
      if (names?.length) {
        matches = [];
        for (const name of names) {
          const wanted = key(name);
          const found =
            all.find((exercise) => key(exercise.name) === wanted) ??
            all.find((exercise) =>
              exercise.aliases.some((alias) => key(alias) === wanted),
            );
          if (!found) {
            missing.push(name);
          } else if (!matches.includes(found)) {
            matches.push(found);
          }
        }
      } else {
        const needle = query?.trim().toLowerCase() ?? '';
        matches = all.filter(
          (exercise) =>
            !exercise.archived &&
            (!needle ||
              [
                exercise.name,
                exercise.category,
                exercise.modality,
                ...exercise.aliases,
                ...exercise.muscles,
                ...exercise.musclesPrimary,
              ]
                .join('|')
                .toLowerCase()
                .includes(needle)),
        );
      }
      const shown = matches.slice(0, limit ?? (names?.length ? 100 : 30));
      const lines = [`# Ćwiczenia (${shown.length}/${matches.length})`];
      for (const exercise of shown) {
        const primary = exercise.musclesPrimary;
        const secondary = exercise.muscles.filter(
          (muscle) => !primary.includes(muscle),
        );
        const flags = [
          exercise.isCustom ? 'custom' : '',
          hidden.has(exercise.id) ? 'hidden' : '',
          exercise.archived ? 'archived' : '',
        ].filter(Boolean);
        const prev = exercise.prevExerciseId
          ? byId.get(exercise.prevExerciseId)?.name
          : null;
        const next = exercise.nextExerciseId
          ? byId.get(exercise.nextExerciseId)?.name
          : null;
        const parts = [
          `${exercise.modality}/${exercise.category}`,
          exercise.measurement,
          exercise.difficulty ?? '',
          primary.length ? `primary: ${primary.join('/')}` : '',
          secondary.length
            ? `${primary.length ? 'secondary' : 'muscles'}: ${secondary.join('/')}`
            : '',
          exercise.equipment.length
            ? `equipment: ${exercise.equipment.join('/')}`
            : '',
          exercise.family ? `family: ${exercise.family}` : '',
          prev ? `easier: ${prev}` : '',
          next ? `harder: ${next}` : '',
          exercise.variants.length
            ? `variants: ${exercise.variants.join(' → ')}`
            : '',
          exercise.aliases.length ? `aka: ${exercise.aliases.join('/')}` : '',
          flags.length ? `[${flags.join(', ')}]` : '',
        ].filter(Boolean);
        lines.push(`- ${exercise.name}: ${parts.join('; ')}`);
        const description = details
          ? exercise.description.replace(/\s+/g, ' ').trim()
          : '';
        if (description) {
          lines.push(`  ${description}`);
        }
      }
      if (missing.length) {
        lines.push(`Nie znaleziono: ${missing.join(', ')}`);
      }

      return text(lines.join('\n'));
    },
  );

  return server;
};

export const createMcpRoutes = (client: Client) => {
  const routes = new Hono();

  routes.use(
    '/mcp',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowHeaders: [
        'Authorization',
        'Content-Type',
        'Mcp-Protocol-Version',
        'Mcp-Session-Id',
        'Last-Event-ID',
      ],
      exposeHeaders: ['WWW-Authenticate', 'Mcp-Session-Id'],
    }),
  );

  // Per-IP token bucket, after CORS so preflight is not counted:
  // 60 burst, then 1/s sustained (MCP clients make a few tool calls per task).
  routes.use(
    '/mcp',
    rateLimitMiddleware(
      createRateLimiter({ capacity: 60, refillIntervalMs: 1_000 }),
    ),
  );

  routes.all('/mcp', async (c) => {
    const token = bearerOf(c.req.header('authorization'));
    let userId: string | null = null;
    if (token && isOwnerToken(token)) {
      userId = process.env.MCP_USER_ID?.trim() || null;
      if (!userId) {
        return c.json({ error: 'MCP_USER_ID is not configured' }, 503);
      }
    } else if (token) {
      userId = (await verifyAccessToken(client, token))?.userId ?? null;
    }
    if (!userId) {
      const invalid = token ? ', error="invalid_token"' : '';

      return c.json({ error: 'Unauthorized' }, 401, {
        'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataUrl(c)}", scope="${MCP_SCOPE}"${invalid}`,
      });
    }
    if (c.req.method !== 'POST') {
      // Stateless: no server-initiated SSE stream and no sessions to delete.
      return c.json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
    }
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
      sessionIdGenerator: undefined,
    });
    await buildServer(client, userId).connect(transport);

    return transport.handleRequest(c.req.raw);
  });

  return routes;
};
