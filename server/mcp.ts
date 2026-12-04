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
import type { IRowData } from '../shared/types.ts';
import type { DB } from './db.ts';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

import { addDays, DATE_RE } from './analytics/dates.ts';
import { getGoal, goalHistory } from './analytics/goals.ts';
import { MCP_SCOPE, resourceMetadataUrl, verifyAccessToken } from './oauth.ts';
import { getDiary, getSettings, listPeople } from './repository.ts';
import { listExercises } from './training/exercises.ts';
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

const inRange = (date: string, from: string, to: string): boolean =>
  date >= from && date <= to;

const mean = (values: number[]): number | null =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

const diaryMarkdown = (rows: IRowData[], from: string, to: string): string => {
  const byDay = new Map<string, IRowData[]>();
  for (const row of rows) {
    const date = row.date.split('T')[0];
    if (inRange(date, from, to)) {
      byDay.set(date, [...(byDay.get(date) ?? []), row]);
    }
  }
  const days = [...byDay.keys()].sort().reverse();
  const sum = (
    items: IRowData[],
    key: 'kcal' | 'protein' | 'fat' | 'carbs',
  ) => {
    const values = items
      .map((item) => item[key])
      .filter((value): value is number => value !== null);

    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  const lines = [`# Dziennik ${from} → ${to}`, 'kcal, P/F/C w g, waga w kg'];
  const totals: Record<'kcal' | 'protein' | 'fat' | 'carbs', number[]> = {
    kcal: [],
    protein: [],
    fat: [],
    carbs: [],
  };
  for (const date of days) {
    const items = byDay.get(date) ?? [];
    const macros = (['kcal', 'protein', 'fat', 'carbs'] as const).map((key) => {
      const value = sum(items, key);
      if (value !== null && items.some((item) => item.completed !== false)) {
        totals[key].push(value);
      }

      return value;
    });
    const weight = items.find((item) => item.weight !== null)?.weight ?? null;
    const open = items.every((item) => item.completed === false)
      ? ' (niezamknięty)'
      : '';
    lines.push(
      `- ${date}: ${num(macros[0], 0)} kcal, P${num(macros[1], 0)} F${num(macros[2], 0)} C${num(macros[3], 0)}${weight !== null ? `, ${num(weight)} kg` : ''}${open}`,
    );
  }
  if (!days.length) {
    lines.push('Brak wpisów.');
  } else {
    lines.push(
      `Średnio (${totals.kcal.length} dni z kcal): ${num(mean(totals.kcal), 0)} kcal, P${num(mean(totals.protein), 0)} F${num(mean(totals.fat), 0)} C${num(mean(totals.carbs), 0)}`,
    );
  }

  return lines.join('\n');
};

const weightMarkdown = (rows: IRowData[], from: string, to: string): string => {
  const points = new Map<string, number>();
  for (const row of rows) {
    const date = row.date.split('T')[0];
    if (row.weight !== null && inRange(date, from, to)) {
      points.set(date, row.weight);
    }
  }
  const dates = [...points.keys()].sort();
  const lines = [`# Waga ${from} → ${to}`, 'kg'];
  if (!dates.length) {
    return [...lines, 'Brak pomiarów.'].join('\n');
  }
  const values = dates.map((date) => points.get(date) ?? 0);
  const first = values[0];
  const last = values[values.length - 1];
  lines.push(
    `${dates.length} pomiarów, pierwszy ${num(first)}, ostatni ${num(last)} (${last - first >= 0 ? '+' : ''}${num(last - first)}), min ${num(Math.min(...values))}, max ${num(Math.max(...values))}, średnia ${num(mean(values))}`,
  );
  for (const date of [...dates].reverse()) {
    lines.push(`- ${date}: ${num(points.get(date))}`);
  }

  return lines.join('\n');
};

const ageFromBirthDate = (birthDate: string | null): number | null => {
  if (!birthDate || !DATE_RE.test(birthDate)) {
    return null;
  }
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [ty, tm, td] = today().split('-').map(Number);

  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
};

const buildServer = (db: DB, userId: string): McpServer => {
  const personOf = (): string => {
    const people = listPeople(db, userId);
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
        'Workout log as compact Markdown, newest first (one line per exercise, sets collapsed, e.g. "Pull-up: 8×25kg, 6×25kg"). Includes workout notes (under the heading), exercise notes (after —), per-set notes in quotes, RPE/RIR, rest, assistance, attempts, supersets and session blocks. Dates are YYYY-MM-DD.',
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
      },
      annotations: readOnly,
    },
    ({ from, to, limit }) =>
      text(
        exportWorkoutsMarkdown(
          db,
          personOf(),
          from ?? null,
          to ?? null,
          limit ?? 20,
        ),
      ),
  );

  server.registerTool(
    'get_diary',
    {
      description:
        'Nutrition diary per day: kcal and protein/fat/carbs totals (and weight if logged), plus the average. Default range: last 14 days.',
      inputSchema: {
        from: dateArg.optional().describe('Start date, inclusive'),
        to: dateArg.optional().describe('End date, inclusive'),
      },
      annotations: readOnly,
    },
    ({ from, to }) => {
      const end = to ?? today();

      return text(
        diaryMarkdown(getDiary(db, personOf()), from ?? addDays(end, -13), end),
      );
    },
  );

  server.registerTool(
    'get_weight',
    {
      description:
        'Body weight measurements (kg) with a summary (first, last, change, min, max, mean). Default range: last 90 days.',
      inputSchema: {
        from: dateArg.optional().describe('Start date, inclusive'),
        to: dateArg.optional().describe('End date, inclusive'),
      },
      annotations: readOnly,
    },
    ({ from, to }) => {
      const end = to ?? today();

      return text(
        weightMarkdown(
          getDiary(db, personOf()),
          from ?? addDays(end, -89),
          end,
        ),
      );
    },
  );

  server.registerTool(
    'get_goals',
    {
      description:
        'Daily calorie/macro targets (with recent changes) and profile basics: height, sex, age (from birth date), activity factor, current weight.',
      annotations: readOnly,
    },
    () => {
      const personId = personOf();
      const goal = getGoal(db, personId);
      const settings = getSettings(db, personId);
      const lines = ['# Cele i profil'];
      lines.push(
        goal
          ? `Cel dzienny: ${num(goal.kcal, 0)} kcal, P${num(goal.protein, 0)} F${num(goal.fat, 0)} C${num(goal.carbs, 0)}`
          : 'Cel dzienny: nie ustawiony',
      );
      const history = goalHistory(db, personId).slice(-5);
      if (history.length > 1) {
        lines.push('Zmiany celu:');
        for (const item of history) {
          lines.push(
            `- od ${item.validFrom}: ${num(item.kcal, 0)} kcal, P${num(item.protein, 0)} F${num(item.fat, 0)} C${num(item.carbs, 0)}`,
          );
        }
      }
      if (settings) {
        const age =
          ageFromBirthDate(settings.birthDate) ?? (settings.age || '?');
        const parts = [
          settings.height ? `wzrost ${settings.height} cm` : '',
          settings.sex ? `płeć ${settings.sex}` : '',
          `wiek ${age}`,
          settings.birthDate ? `ur. ${settings.birthDate}` : '',
          settings.activity ? `aktywność ×${settings.activity}` : '',
          settings.weight ? `waga ${settings.weight} kg` : '',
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
        'Exercise library (name, modality/category, measurement, muscles). Filter by name, alias, muscle or category.',
      inputSchema: {
        query: z
          .string()
          .max(80)
          .optional()
          .describe('Case-insensitive filter'),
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
    ({ query, limit }) => {
      const needle = query?.trim().toLowerCase() ?? '';
      const matches = listExercises(db, userId).filter(
        (exercise) =>
          !needle ||
          [
            exercise.name,
            exercise.category,
            exercise.modality,
            ...exercise.aliases,
            ...exercise.muscles,
          ]
            .join('|')
            .toLowerCase()
            .includes(needle),
      );
      const shown = matches.slice(0, limit ?? 30);
      const lines = [`# Ćwiczenia (${shown.length}/${matches.length})`];
      for (const exercise of shown) {
        lines.push(
          `- ${exercise.name}: ${exercise.modality}/${exercise.category}, ${exercise.measurement}${exercise.muscles.length ? `, ${exercise.muscles.slice(0, 4).join('/')}` : ''}`,
        );
      }

      return text(lines.join('\n'));
    },
  );

  return server;
};

export const createMcpRoutes = (db: DB) => {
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

  routes.all('/mcp', async (c) => {
    const token = bearerOf(c.req.header('authorization'));
    let userId: string | null = null;
    if (token && isOwnerToken(token)) {
      userId = process.env.MCP_USER_ID?.trim() || null;
      if (!userId) {
        return c.json({ error: 'MCP_USER_ID is not configured' }, 503);
      }
    } else if (token) {
      userId = verifyAccessToken(db, token)?.userId ?? null;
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
    await buildServer(db, userId).connect(transport);

    return transport.handleRequest(c.req.raw);
  });

  return routes;
};
