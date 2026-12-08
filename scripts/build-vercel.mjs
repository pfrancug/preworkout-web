/**
 * Vercel build: `npm run build:vercel`, run by Vercel as the build command.
 * Writes a Build Output API v3 tree to `.vercel/output/`:
 *   static/              Vite SPA (built with VITE_AI_ENABLED=false)
 *   functions/api.func/  the Hono API (server/vercel.ts bundled by esbuild)
 *                        + db/migrations + db/seeds + server/ai/coach-notes. The remote
 *                        DB client is `@libsql/client/http` (pure JS, bundled);
 *                        the main `@libsql/client` node entry stays external
 *                        and is only reached by a lazy dynamic import in the
 *                        local file:/replica branches of `server/db.ts`,
 *                        which the production (remote) path never executes
 *   config.json          routes: files, /api/* + /.well-known/oauth-* -> function, rest -> index.html
 * Cloud AI is xAI (never Ollama) when AI_ENABLED=true. Docs: docs/deploy-vercel.md
 */
import { execSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const out = join(root, '.vercel', 'output');
const func = join(out, 'functions', 'api.func');
/**
 * Packages kept out of the bundle. Only the main `@libsql/client` node
 * entry: esbuild leaves the lazy `await import('@libsql/client')` in
 * `server/db.ts` as a runtime import instead of bundling (and hoisting)
 * its sqlite3 -> native `libsql` chain. That import only executes in the
 * local `file:`/embedded-replica branches, never on the production remote
 * path, which uses the bundled `@libsql/client/http` entry (pinned via
 * the esbuild alias below, because an external package entry would
 * otherwise also externalize its subpaths)
 */
const EXTERNAL = ['@libsql/client'];
/**
 * Alias target for the http entry: esbuild externalizing the package also
 * externalizes `@libsql/client/http` subpath imports, which would leave a
 * static (hoisted) import in the function bundle. Aliasing the subpath to
 * its installed ESM file bundles the pure-JS http client (and its deps)
 * while the main entry above stays a lazy runtime import. The path is the
 * published layout of the pinned `@libsql/client` (see its `exports` map:
 * `./http` -> `./lib-esm/http.js`); the guard fails the build loudly if a
 * future version moves it.
 */
const LIBSQL_HTTP_ENTRY = join(
  root,
  'node_modules',
  '@libsql',
  'client',
  'lib-esm',
  'http.js',
);
if (!existsSync(LIBSQL_HTTP_ENTRY)) {
  throw new Error(
    `bundled @libsql/client/http entry missing at ${LIBSQL_HTTP_ENTRY}`,
  );
}

// This branch ships the web app without AI entry points. Re-enable by setting this to 'true'.
process.env.VITE_AI_ENABLED = 'false';

console.log('> typecheck');
execSync('npm run typecheck', { cwd: root, stdio: 'inherit' });

console.log('> vite build (VITE_AI_ENABLED=%s)', process.env.VITE_AI_ENABLED);
execSync('npx vite build', { cwd: root, stdio: 'inherit' });

rmSync(out, { force: true, recursive: true });
mkdirSync(func, { recursive: true });
cpSync(join(root, 'dist'), join(out, 'static'), { recursive: true });

console.log('> esbuild server/vercel.ts');
await build({
  alias: { '@libsql/client/http': LIBSQL_HTTP_ENTRY },
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  bundle: true,
  entryPoints: [join(root, 'server', 'vercel.ts')],
  external: EXTERNAL,
  format: 'esm',
  logLevel: 'warning',
  outfile: join(func, 'index.mjs'),
  platform: 'node',
  target: 'node26',
});

// All migrations ship in the bundle, including the historical seed files
// 003/009: 017 is not seed-only (it adds the muscles_primary column) and the
// row-dependent 012 alias updates sit between 009 and 017 in migrate order.
// A fresh production DB therefore gets the library from migrate-on-startup
// exactly as before. The canonical seeds in db/seeds/ ship too (as
// `seeds/`, resolved via SEEDS_DIR in server/vercel.ts on Vercel): they are
// the same rows in idempotent form for first boots whose migration set
// lacks the seed INSERTs, and first-boot seeding must never crash a cold
// start because the files are absent from the bundle.
cpSync(join(root, 'db', 'migrations'), join(func, 'migrations'), {
  recursive: true,
});
cpSync(join(root, 'db', 'seeds'), join(func, 'seeds'), {
  recursive: true,
});
cpSync(join(root, 'server', 'ai', 'coach-notes'), join(func, 'coach-notes'), {
  recursive: true,
});

// The first-boot seeder reads these at runtime; a bundle change must not
// lose them silently.
for (const seedFile of [
  'exercises_calisthenics.sql',
  'exercises_gym.sql',
  'exercises_aliases.sql',
  'exercises_muscles_primary.sql',
]) {
  const copied = join(func, 'seeds', seedFile);
  if (!existsSync(copied) || statSync(copied).size === 0) {
    throw new Error(
      `db/seeds/${seedFile} missing or empty in the Vercel function bundle`,
    );
  }
}

// The AI reads these notes at runtime; a bundle change must not lose them silently.
for (const topic of ['progressions', 'periodization', 'nutrition']) {
  const copied = join(func, 'coach-notes', `${topic}.md`);
  if (!existsSync(copied) || statSync(copied).size === 0) {
    throw new Error(
      `coach-notes/${topic}.md missing or empty in the Vercel function bundle`,
    );
  }
}

writeFileSync(
  join(func, '.vc-config.json'),
  JSON.stringify(
    {
      handler: 'index.mjs',
      includeFiles: ['coach-notes/**', 'migrations/**', 'seeds/**'],
      launcherType: 'Nodejs',
      maxDuration: 300, // Hobby Fluid compute max (chat + tools can exceed 60s)
      // Turso primary is aws-eu-central-1; pin next to it (and to PL users).
      regions: ['fra1'],
      runtime: 'nodejs26.x',
      shouldAddHelpers: false,
      supportsResponseStreaming: true,
    },
    null,
    2,
  ),
);

writeFileSync(
  join(out, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        {
          src: '^/assets/(.*)$',
          headers: { 'cache-control': 'public, max-age=31536000, immutable' },
          continue: true,
        },
        {
          src: '^/models/(.*)$',
          headers: { 'cache-control': 'public, max-age=31536000, immutable' },
          continue: true,
        },
        { handle: 'filesystem' },
        { src: '^/api(?:/.*)?$', dest: '/api' },
        // OAuth discovery for MCP clients (served by the API function).
        {
          src: '^/\\.well-known/(?:oauth-authorization-server|oauth-protected-resource)(?:/.*)?$',
          dest: '/api',
        },
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);

if (!existsSync(join(out, 'static', 'index.html'))) {
  throw new Error('static/index.html missing');
}
console.log('> .vercel/output ready');
