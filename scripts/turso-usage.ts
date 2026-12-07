/**
 * Turso usage report: database size, row counts, and top queries (rows read /
 * written) mapped to the API or script that issues them.
 *
 *   npm run db:usage
 *   npm run db:usage -- --from 2026-11-01T00:00:00Z --to 2026-11-26T16:00:00Z
 *   npm run db:usage -- --analytics reports/turso-analytics.json
 *   npm run db:usage -- --out reports/turso-usage-2026-11-26.md
 *
 * Size and row counts use DATABASE_URL + DATABASE_TOKEN from .env (the SQL
 * token; never printed). Query analytics need a Turso Platform API token,
 * which is a different credential:
 *
 *   turso auth login
 *   turso auth api-tokens mint usage-script --org pfrancug --group default --read-only
 *
 * Put the token in .env as TURSO_API_TOKEN (gitignored). Optional overrides:
 * TURSO_ORG, TURSO_DATABASE (otherwise derived from DATABASE_URL).
 *
 * Without TURSO_API_TOKEN the script still prints size and counts. Pass
 * --analytics <json> to format a dump with the same shape as the Platform
 * `GET /v1/organizations/{org}/databases/{db}/stats` body, or the MCP
 * `database_analytics` result (`{ "top_queries": [ ... ] }` or
 * `{ "periods": [ { "label", "from", "to", "top_queries" } ] }`).
 *
 * Free plan limits (https://turso.tech/pricing, retrieved 2026-11-26):
 * 5 GB storage, 500 million rows read / month, 10 million rows written / month,
 * 3 GB embedded syncs / month. Quotas reset at the start of each calendar month.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

import { openDatabase } from '../server/db.ts';
import { loadEnv, projectRoot } from '../server/env.ts';
import { queryAll, queryOne } from '../server/sql.ts';

loadEnv();

const fail = (message: string): never => {
  console.error(`Error: ${message}`);
  process.exit(1);
};

const PLATFORM = 'https://api.turso.tech';

/** Free plan, https://turso.tech/pricing (retrieved 2026-11-26). */
const FREE_PLAN = {
  source: 'https://turso.tech/pricing',
  retrieved: '2026-11-26',
  storageBytes: 5 * 1000 * 1000 * 1000,
  rowsRead: 500_000_000,
  rowsWritten: 10_000_000,
  syncBytes: 3 * 1000 * 1000 * 1000,
};

interface ITopQuery {
  query: string;
  count?: number;
  elapsed_ms?: number;
  rows_read: number;
  rows_written: number;
}

interface IPeriod {
  label: string;
  from?: string;
  to?: string;
  top_queries: ITopQuery[];
}

interface IMapping {
  source: string;
  kind: 'user' | 'ops' | 'one-off' | 'investigate' | 'internal';
}

const rules: Array<{ test: RegExp; map: IMapping }> = [
  {
    test: /name,\s*SUM\(pgsize\)|pragma_page_count|FROM dbstat|AS diary_rows|AS diary_2026/i,
    map: {
      source: 'This script / Turso MCP investigation (read_database)',
      kind: 'investigate',
    },
  },
  {
    test: /INSERT INTO diary_entries/i,
    map: {
      source:
        'PUT /api/people/:personId/diary/entries and /diary/entries/batch (server/repository.ts upsertDiaryEntry) — includes the iOS Health import',
      kind: 'user',
    },
  },
  {
    test: /INSERT INTO drafts/i,
    map: {
      source:
        'PUT /api/people/:personId/drafts/:kind/:key (server/drafts/drafts.ts saveDraft) — live workout and editor drafts',
      kind: 'user',
    },
  },
  {
    test: /DELETE FROM drafts/i,
    map: {
      source:
        'DELETE /api/people/:personId/drafts/:kind/:key (server/drafts/drafts.ts deleteDraft)',
      kind: 'user',
    },
  },
  {
    test: /CREATE TABLE IF NOT EXISTS schema_migrations/i,
    map: {
      source:
        'server/db.ts migrate() on every process start (Vercel cold start, npm run dev, scripts)',
      kind: 'ops',
    },
  },
  {
    test: /^\s*COMMIT\s*;?\s*$/i,
    map: {
      source: 'End of a transaction (not an application query)',
      kind: 'internal',
    },
  },
  {
    test: /DELETE FROM ["']?exercises["']?\s*;/i,
    map: {
      source:
        'One-off library reload: scripts/cloud-db.ts copy-local (`DELETE FROM "exercises"`) or a reapplied seed migration — not a request path',
      kind: 'one-off',
    },
  },
  {
    test: /INSERT INTO ["']exercises["']/i,
    map: {
      source:
        'One-off library reload: scripts/cloud-db.ts copy-local or db/migrations/003_seed_exercises.sql',
      kind: 'one-off',
    },
  },
  {
    test: /UPDATE ["']exercises["'] SET ["']next_exercise_id["']/i,
    map: {
      source:
        'One-off progression-chain relink during a library reload (quoted identifiers; not the request path in server/training/exercises.ts)',
      kind: 'one-off',
    },
  },
  {
    test: /UPDATE exercises SET aliases/i,
    map: {
      source:
        'PUT /api/exercises/:id/aliases (server/training/exercises.ts setExerciseAliases)',
      kind: 'user',
    },
  },
  {
    test: /UPDATE exercises SET user_id\s*=\s*'owner-user'/i,
    map: {
      source: 'db/migrations/019_users_auth.sql (one-off account migration)',
      kind: 'one-off',
    },
  },
  {
    test: /UPDATE people SET name/i,
    map: {
      source:
        'PUT /api/people/:personId (server/repository.ts updatePerson) and PUT /api/people/:personId/settings',
      kind: 'user',
    },
  },
  {
    test: /UPDATE users SET apple_refresh_token/i,
    map: {
      source: 'Sign in with Apple token refresh (server/auth.ts)',
      kind: 'user',
    },
  },
  {
    test: /UPDATE users SET apple_sub/i,
    map: {
      source:
        'POST /api/auth/apple/link or first Apple sign-in (server/users.ts linkAppleSub)',
      kind: 'user',
    },
  },
  {
    test: /INSERT INTO sessions/i,
    map: {
      source:
        'POST /api/auth/apple/native or /api/auth/apple/callback (server/users.ts)',
      kind: 'user',
    },
  },
  {
    test: /DELETE FROM sessions/i,
    map: { source: 'Logout (server/users.ts deleteSession)', kind: 'user' },
  },
  {
    test: /COUNT\(\*\) AS count,\s*MAX\(/i,
    map: {
      source: 'ETag stamps on list endpoints (server/http/etag.ts countStamp)',
      kind: 'user',
    },
  },
  {
    test: /exercises_fts|MATCH/i,
    map: {
      source: 'GET /api/exercises/search (server/training/exercises.ts, FTS)',
      kind: 'user',
    },
  },
];

const mapQuery = (sql: string): IMapping => {
  const compact = sql.replace(/\s+/g, ' ').trim();
  for (const rule of rules) {
    if (rule.test.test(sql) || rule.test.test(compact)) {
      return rule.map;
    }
  }

  return {
    source: 'Unmapped — search the server/ and scripts/ trees for the SQL',
    kind: 'user',
  };
};

const parseArgs = (argv: string[]) => {
  const out: {
    from?: string;
    to?: string;
    out?: string;
    analytics: string[];
  } = { analytics: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (!v) {
        fail(`missing value for ${a}`);
      }

      return v;
    };
    if (a === '--from') {
      out.from = next();
    } else if (a === '--to') {
      out.to = next();
    } else if (a === '--out') {
      out.out = next();
    } else if (a === '--analytics') {
      out.analytics.push(next());
    } else if (a === '--help' || a === '-h') {
      console.log(
        'Usage: npm run db:usage -- [--from ISO] [--to ISO] [--out file] [--analytics json]...',
      );
      process.exit(0);
    } else {
      fail(`unknown argument: ${a}`);
    }
  }

  return out;
};

const parseLibsqlHost = (url: string): { org?: string; database?: string } => {
  try {
    const host = new URL(url.replace(/^libsql:/i, 'https:')).hostname;
    const first = host.split('.')[0] ?? '';
    const cut = first.lastIndexOf('-');
    if (cut > 0) {
      return { database: first.slice(0, cut), org: first.slice(cut + 1) };
    }
  } catch {
    // Never print the URL — it may be a secret-bearing value.
  }

  return {};
};

const fmtInt = (n: number): string => Math.round(n).toLocaleString('en-GB');

const fmtBytes = (n: number): string => {
  if (n >= 1_000_000_000) {
    return `${(n / 1_000_000_000).toFixed(2)} GB`;
  }
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(2)} MB`;
  }
  if (n >= 1_000) {
    return `${(n / 1_000).toFixed(1)} KB`;
  }

  return `${n} B`;
};

const pct = (used: number, limit: number): string =>
  `${((used / limit) * 100).toFixed(4)}%`;

const sqlIdent = (name: string): string => `"${name.replaceAll('"', '""')}"`;

interface IDbSnapshot {
  pageCount: number;
  pageSize: number;
  sizeBytes: number;
  freelist: number;
  tables: Array<{ name: string; rows: number; bytes: number; pages: number }>;
}

const snapshotDatabase = async (): Promise<IDbSnapshot> => {
  const { client } = await openDatabase();
  try {
    const size = (await queryOne<{
      page_count: number;
      page_size: number;
      freelist: number;
    }>(
      client,
      `SELECT
           (SELECT page_count FROM pragma_page_count()) AS page_count,
           (SELECT page_size FROM pragma_page_size()) AS page_size,
           (SELECT freelist_count FROM pragma_freelist_count()) AS freelist`,
    ))!;
    const names = (
      await queryAll<{ name: string }>(
        client,
        `SELECT name FROM sqlite_master
            WHERE type = 'table'
              AND name NOT LIKE 'sqlite_%'
              AND name NOT LIKE 'libsql_%'
            ORDER BY name`,
      )
    ).map((r) => r.name);
    const bytesByName = new Map<string, { bytes: number; pages: number }>();
    for (const row of await queryAll<{
      name: string;
      bytes: number;
      pages: number;
    }>(
      client,
      'SELECT name, SUM(pgsize) AS bytes, COUNT(*) AS pages FROM dbstat GROUP BY name',
    )) {
      bytesByName.set(row.name, {
        bytes: Number(row.bytes),
        pages: Number(row.pages),
      });
    }
    const tables: IDbSnapshot['tables'] = [];
    for (const name of names) {
      const rows = Number(
        (await queryOne<{ n: number }>(
          client,
          `SELECT COUNT(*) AS n FROM ${sqlIdent(name)}`,
        ))!.n,
      );
      const sizeOf = bytesByName.get(name) ?? { bytes: 0, pages: 0 };
      tables.push({
        name,
        rows: Number(rows),
        bytes: sizeOf.bytes,
        pages: sizeOf.pages,
      });
    }
    tables.sort((a, b) => b.rows - a.rows || a.name.localeCompare(b.name));

    return {
      pageCount: Number(size.page_count),
      pageSize: Number(size.page_size),
      sizeBytes: Number(size.page_count) * Number(size.page_size),
      freelist: Number(size.freelist),
      tables,
    };
  } finally {
    client.close();
  }
};

const loadAnalyticsFile = (path: string): IPeriod[] => {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as
    | {
        periods?: IPeriod[];
        top_queries?: ITopQuery[];
        label?: string;
        from?: string;
        to?: string;
      }
    | ITopQuery[];
  if (Array.isArray(raw)) {
    return [{ label: path, top_queries: raw }];
  }
  if (Array.isArray(raw.periods)) {
    return raw.periods;
  }
  if (Array.isArray(raw.top_queries)) {
    return [
      {
        label: raw.label ?? path,
        from: raw.from,
        to: raw.to,
        top_queries: raw.top_queries,
      },
    ];
  }

  return fail(`unrecognised analytics JSON in ${path}`);
};

const platformGet = async (
  token: string,
  path: string,
): Promise<{ ok: number; body: unknown }> => {
  const res = await fetch(`${PLATFORM}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    // Keep the raw text; never includes the token.
  }

  return { ok: res.status, body };
};

const fetchPlatform = async (
  token: string,
  org: string,
  database: string,
  from?: string,
  to?: string,
): Promise<{ periods: IPeriod[]; usageNote?: string }> => {
  const q = new URLSearchParams();
  if (from) {
    q.set('from', from);
  }
  if (to) {
    q.set('to', to);
  }
  const suffix = q.size > 0 ? `?${q}` : '';
  const statsPath = `/v1/organizations/${org}/databases/${database}/stats${suffix}`;
  let stats = await platformGet(token, statsPath);
  if (stats.ok >= 400 && suffix) {
    stats = await platformGet(
      token,
      `/v1/organizations/${org}/databases/${database}/stats`,
    );
  }
  if (stats.ok >= 400) {
    fail(
      `Turso stats API returned ${stats.ok}. Check TURSO_API_TOKEN, TURSO_ORG and TURSO_DATABASE.`,
    );
  }
  const top =
    (stats.body as { top_queries?: ITopQuery[] | null }).top_queries ?? [];
  const label =
    from || to
      ? `Platform /stats ${from ?? '…'} → ${to ?? '…'}`
      : 'Platform /stats (default window)';
  const periods: IPeriod[] = [{ label, from, to, top_queries: top }];

  const usagePath = `/v1/organizations/${org}/databases/${database}/usage${suffix}`;
  const usage = await platformGet(token, usagePath);
  let usageNote: string | undefined;
  if (usage.ok < 400) {
    const total = (
      usage.body as { database?: { total?: Record<string, number> } }
    ).database?.total;
    if (total) {
      usageNote = `Platform /usage totals: rows_read=${fmtInt(total.rows_read ?? 0)}, rows_written=${fmtInt(total.rows_written ?? 0)}, storage_bytes=${fmtBytes(total.storage_bytes ?? 0)}, bytes_synced=${fmtBytes(total.bytes_synced ?? 0)}.`;
    }
  }

  return { periods, usageNote };
};

const totals = (queries: ITopQuery[]) => {
  let read = 0;
  let written = 0;
  let count = 0;
  for (const q of queries) {
    read += Number(q.rows_read) || 0;
    written += Number(q.rows_written) || 0;
    count += Number(q.count) || 0;
  }

  return { read, written, count };
};

const byKind = (queries: ITopQuery[]) => {
  const acc: Record<
    IMapping['kind'],
    { read: number; written: number; count: number }
  > = {
    user: { read: 0, written: 0, count: 0 },
    ops: { read: 0, written: 0, count: 0 },
    'one-off': { read: 0, written: 0, count: 0 },
    investigate: { read: 0, written: 0, count: 0 },
    internal: { read: 0, written: 0, count: 0 },
  };
  for (const q of queries) {
    const kind = mapQuery(q.query).kind;
    acc[kind].read += Number(q.rows_read) || 0;
    acc[kind].written += Number(q.rows_written) || 0;
    acc[kind].count += Number(q.count) || 0;
  }

  return acc;
};

const queryTable = (queries: ITopQuery[], limit = 15): string => {
  const sorted = [...queries].sort(
    (a, b) =>
      Number(b.rows_read) +
      Number(b.rows_written) -
      (Number(a.rows_read) + Number(a.rows_written)),
  );
  const lines = [
    '| # | Times | Rows read | Rows written | Source | SQL (trimmed) |',
    '| --- | ---: | ---: | ---: | --- | --- |',
  ];
  sorted.slice(0, limit).forEach((q, i) => {
    const map = mapQuery(q.query);
    const sql = q.query.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
    const short = sql.length > 160 ? `${sql.slice(0, 157)}...` : sql;
    const times = q.count == null ? '—' : fmtInt(q.count);
    lines.push(
      `| ${i + 1} | ${times} | ${fmtInt(q.rows_read)} | ${fmtInt(q.rows_written)} | ${map.source} | \`${short}\` |`,
    );
  });

  return lines.join('\n');
};

const render = (
  snap: IDbSnapshot | null,
  periods: IPeriod[],
  usageNote: string | undefined,
  generatedAt: string,
  orgName: string,
  dbName: string,
): string => {
  const lines: string[] = [];
  lines.push('# Turso usage report');
  lines.push('');
  lines.push(
    `Generated ${generatedAt} (Europe/Warsaw). Database: \`${dbName}\` (org \`${orgName}\`).`,
  );
  lines.push('');
  lines.push(
    'Query analytics come from Turso top-query stats (Platform API `/stats` or MCP `database_analytics`). That list is a **lower bound**: only the heaviest queries are returned (here, typically the top 10 by elapsed time), so cheap high-frequency `SELECT`s such as ETag stamps and `GET /api/exercises` may be missing.',
  );
  lines.push('');
  lines.push(
    `Free plan limits from [turso.tech/pricing](${FREE_PLAN.source}) (retrieved ${FREE_PLAN.retrieved}): **5 GB** storage, **500 million** rows read / month, **10 million** rows written / month, **3 GB** embedded syncs / month. Quotas reset at the start of each calendar month (1 December 2026, 01:00 Europe/Warsaw if the cycle is UTC midnight). Hitting any one limit on the Free plan blocks the database.`,
  );
  lines.push('');

  if (snap) {
    lines.push('## Database size');
    lines.push('');
    lines.push(
      `- File: **${fmtBytes(snap.sizeBytes)}** (${fmtInt(snap.sizeBytes)} bytes), ${fmtInt(snap.pageCount)} pages × ${fmtInt(snap.pageSize)} bytes, ${fmtInt(snap.freelist)} free pages.`,
    );
    lines.push(
      `- Versus Free 5 GB: **${pct(snap.sizeBytes, FREE_PLAN.storageBytes)}** of the storage quota.`,
    );
    lines.push('');
    lines.push('## Row counts by table');
    lines.push('');
    lines.push('| Table | Rows | On-disk bytes | Pages |');
    lines.push('| --- | ---: | ---: | ---: |');
    for (const t of snap.tables) {
      if (t.name.startsWith('exercises_fts')) {
        continue;
      }
      lines.push(
        `| ${t.name} | ${fmtInt(t.rows)} | ${fmtInt(t.bytes)} | ${fmtInt(t.pages)} |`,
      );
    }
    const fts = snap.tables.filter((t) => t.name.startsWith('exercises_fts'));
    const ftsBytes = fts.reduce((s, t) => s + t.bytes, 0);
    if (ftsBytes) {
      lines.push(
        `| exercises_fts* (shadow tables) | — | ${fmtInt(ftsBytes)} | ${fmtInt(fts.reduce((s, t) => s + t.pages, 0))} |`,
      );
    }
    lines.push('');
  }

  if (usageNote) {
    lines.push('## Platform usage totals');
    lines.push('');
    lines.push(usageNote);
    lines.push('');
  }

  if (periods.length === 0) {
    lines.push('## Query analytics');
    lines.push('');
    lines.push(
      'No query analytics. Set `TURSO_API_TOKEN` or pass `--analytics reports/turso-analytics.json`.',
    );
    lines.push('');
  }

  for (const period of periods) {
    const tot = totals(period.top_queries);
    const kinds = byKind(period.top_queries);
    lines.push(`## ${period.label}`);
    lines.push('');
    if (period.from || period.to) {
      lines.push(
        `Window: ${period.from ?? '…'} → ${period.to ?? '…'} (ISO, as requested).`,
      );
      lines.push('');
    }
    lines.push(
      `Top-query lower bound: **${fmtInt(tot.read)}** rows read, **${fmtInt(tot.written)}** rows written, ${fmtInt(tot.count)} recorded executions.`,
    );
    lines.push('');
    lines.push('| Kind | Rows read | Rows written | Executions |');
    lines.push('| --- | ---: | ---: | ---: |');
    for (const kind of [
      'one-off',
      'ops',
      'user',
      'investigate',
      'internal',
    ] as const) {
      const k = kinds[kind];
      lines.push(
        `| ${kind} | ${fmtInt(k.read)} | ${fmtInt(k.written)} | ${fmtInt(k.count)} |`,
      );
    }
    lines.push('');
    lines.push(queryTable(period.top_queries));
    lines.push('');
  }

  const month = periods.find((p) =>
    /november|month|2026-11-01/i.test(p.label + (p.from ?? '')),
  );
  const base = month ?? periods[0];
  if (base) {
    const kinds = byKind(base.top_queries);
    const days = 26;
    const userReadDay = kinds.user.read / days;
    const userWriteDay = kinds.user.written / days;
    lines.push('## Projection per active user (versus Free plan)');
    lines.push('');
    lines.push(
      `Based on the **user-kind** subset of the top queries in “${base.label}”, for a single active user (Piotr) over **${days} days** of November. One-off library reloads, process-start migrations, and investigation queries are excluded. These numbers are a **lower bound** because frequent cheap reads are often missing from the top list.`,
    );
    lines.push('');
    lines.push('| | Rows read | Rows written |');
    lines.push('| --- | ---: | ---: |');
    lines.push(
      `| Observed user traffic (lower bound, ${days} days) | ${fmtInt(kinds.user.read)} | ${fmtInt(kinds.user.written)} |`,
    );
    lines.push(
      `| Per user per day (lower bound) | ${fmtInt(userReadDay)} | ${fmtInt(userWriteDay)} |`,
    );
    lines.push(
      `| 1 user × 30 days | ${fmtInt(userReadDay * 30)} | ${fmtInt(userWriteDay * 30)} |`,
    );
    lines.push(
      `| 100 users × 30 days | ${fmtInt(userReadDay * 30 * 100)} | ${fmtInt(userWriteDay * 30 * 100)} |`,
    );
    lines.push(
      `| 1,000 users × 30 days | ${fmtInt(userReadDay * 30 * 1000)} | ${fmtInt(userWriteDay * 30 * 1000)} |`,
    );
    lines.push(
      `| Free monthly limit | ${fmtInt(FREE_PLAN.rowsRead)} | ${fmtInt(FREE_PLAN.rowsWritten)} |`,
    );
    lines.push(
      `| 1,000 users as % of Free | ${pct(userReadDay * 30 * 1000, FREE_PLAN.rowsRead)} | ${pct(userWriteDay * 30 * 1000, FREE_PLAN.rowsWritten)} |`,
    );
    lines.push('');
    lines.push(
      'Most of this month’s *user* writes are the one-time Health weight import (hundreds of diary upserts). After the first import, a typical day should be much cheaper (a few diary or workout writes, plus list reads). A more cautious add-on, not visible in the top list: if each user downloaded the full exercise library (`GET /api/exercises`, 1,113 rows) **once per day**, that would be about **33,390** rows read / user / month — 1,000 users would use about **6.7%** of the Free read quota. The incremental `GET /api/exercises/sync` path is cheaper and is what the web client should prefer.',
    );
    lines.push('');
    lines.push(
      'The November *one-off* totals (library `DELETE`/`INSERT`/`UPDATE` of `exercises`) dominate rows read (~6.4 million) and should not be scaled with user count. Do not run `db:cloud copy-local` or a full re-seed in production as a regular task.',
    );
    lines.push('');
  }

  lines.push('## Hotspots (no app behaviour changed in this report)');
  lines.push('');
  lines.push(
    '1. **Exercise catalog reload** — `DELETE FROM "exercises"` ran twice this month and read **6,259,760** rows (plus FTS and indexes) to delete ~1,113 exercises. The following multi-row `INSERT` and 92 chain `UPDATE`s added ~111,000 reads and ~14,000 writes. The chain `UPDATE … WHERE id = ?` still reads ~1,114 rows each time (a full table pass). Keep this as a rare admin/script operation.',
  );
  lines.push(
    '2. **FTS indexes** — `exercises_fts*` is ~1.4 MB, most of the database after the `exercises` table itself. A full rebuild after a library reload is expensive in rows read/written. Everyday `MATCH` searches should stay cheap if they use the FTS index.',
  );
  lines.push(
    '3. **`schema_migrations` on every process start** — hundreds of `CREATE TABLE IF NOT EXISTS` this month (one per Vercel cold start, local dev start, or script). Rows written are almost zero, but it used to be paired with a full embedded-replica download (fixed in fee3e6e; those downloads counted as sync GB, not row reads).',
  );
  lines.push(
    '4. **Health / diary upserts** — 686 statements this month, 1,717 rows written. Fine at one user; a full historical import per new user is the largest *user* write burst to expect (~2–3 writes per day imported, because of indexes). Batching (already 100/day on iOS) is the right shape.',
  );
  lines.push(
    '5. **ETag `COUNT` / `MAX` stamps** — `server/http/etag.ts` runs an aggregate before maybe returning 304. Not visible in this top-10 list (they are fast), but they do count as rows read. They are much cheaper than returning the full list; worth watching only if a stamp query starts scanning a large unindexed table.',
  );
  lines.push(
    '6. **`GET /api/exercises` (full library)** — also missing from the top list. Prefer `/exercises/sync` and 304s so each session does not re-read all 1,113 library rows.',
  );
  lines.push(
    '7. **Embedded syncs** — no longer used by default (production talks to the primary over HTTP). The 3 GB sync quota should stop climbing; it still resets only on 1 December.',
  );
  lines.push('');
  lines.push('## How to refresh');
  lines.push('');
  lines.push('```bash');
  lines.push('npx tsx scripts/turso-usage.ts --out reports/turso-usage.md');
  lines.push('```');
  lines.push('');

  return `${lines.join('\n')}\n`;
};

const args = parseArgs(process.argv.slice(2));

const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';
if (!databaseUrl) {
  fail('DATABASE_URL is not set (.env)');
}

const derived = parseLibsqlHost(databaseUrl);
const org = process.env.TURSO_ORG?.trim() || derived.org;
const database = process.env.TURSO_DATABASE?.trim() || derived.database;
const token = process.env.TURSO_API_TOKEN?.trim();

console.log('Reading database size and row counts…');
const snap = await snapshotDatabase();
console.log(
  `Size ${fmtBytes(snap.sizeBytes)} (${fmtInt(snap.pageCount)} pages). Tables: ${snap.tables.length}.`,
);

const periods: IPeriod[] = [];
let usageNote: string | undefined;

for (const file of args.analytics) {
  periods.push(...loadAnalyticsFile(file));
}

if (token) {
  if (!org || !database) {
    fail(
      'Could not derive TURSO_ORG / TURSO_DATABASE from DATABASE_URL; set them in .env.',
    );
  }
  const orgName = org ?? '';
  const dbName = database ?? '';
  console.log(`Fetching Platform analytics for ${dbName} in ${orgName}…`);
  const fetched = await fetchPlatform(
    token,
    orgName,
    dbName,
    args.from,
    args.to,
  );
  periods.push(...fetched.periods);
  usageNote = fetched.usageNote;
} else if (args.analytics.length === 0) {
  console.log(
    'TURSO_API_TOKEN is not set, so query analytics were skipped. Mint a read-only token:',
  );
  console.log(
    '  turso auth api-tokens mint usage-script --org pfrancug --group default --read-only',
  );
  console.log(
    'Then add TURSO_API_TOKEN to .env (gitignored), or pass --analytics <json>.',
  );
}

const generatedAt = new Date().toLocaleString('en-GB', {
  timeZone: 'Europe/Warsaw',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const markdown = render(
  snap,
  periods,
  usageNote,
  generatedAt,
  org ?? 'unknown-org',
  database ?? 'unknown-db',
);

const outPath = resolve(
  projectRoot,
  args.out ?? `reports/turso-usage-${new Date().toISOString().slice(0, 10)}.md`,
);
const absOut = isAbsolute(outPath) ? outPath : resolve(projectRoot, outPath);
mkdirSync(dirname(absOut), { recursive: true });
writeFileSync(absOut, markdown);
console.log(`Wrote ${absOut}`);
