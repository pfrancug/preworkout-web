/**
 * Vercel build: `npm run build:vercel`, run by Vercel as the build command.
 * Writes a Build Output API v3 tree to `.vercel/output/`:
 *   static/              Vite SPA (built with VITE_AI_ENABLED=false)
 *   functions/api.func/  the Hono API (server/vercel.ts bundled by esbuild)
 *                        + db/migrations + server/ai/coach-notes + the native `libsql` package
 *   config.json          routes: files, /api/* + /.well-known/oauth-* -> function, rest -> index.html
 * Cloud AI is xAI (never Ollama) when AI_ENABLED=true. Docs: docs/deploy-vercel.md
 */
import { execSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const out = join(root, '.vercel', 'output');
const func = join(out, 'functions', 'api.func');
/** Native / runtime-resolved packages: not bundled, copied with their dependencies. */
const EXTERNAL = ['libsql'];
const COPIED = ['libsql'];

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

cpSync(join(root, 'db', 'migrations'), join(func, 'migrations'), {
  recursive: true,
});
cpSync(join(root, 'server', 'ai', 'coach-notes'), join(func, 'coach-notes'), {
  recursive: true,
});

// The AI reads these notes at runtime; a bundle change must not lose them silently.
for (const topic of ['progressions', 'periodization', 'nutrition']) {
  const copied = join(func, 'coach-notes', `${topic}.md`);
  if (!existsSync(copied) || statSync(copied).size === 0) {
    throw new Error(
      `coach-notes/${topic}.md missing or empty in the Vercel function bundle`,
    );
  }
}

/** Node-style lookup of `<dir>/node_modules/<name>/package.json` up the tree (ignores `exports`). */
const findPackageJson = (name, fromDir) => {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name, 'package.json');
    if (existsSync(candidate)) {
      return candidate;
    }
    if (dirname(dir) === dir) {
      return null;
    }
  }
};

/** Copy a package (and, recursively, its dependencies + installed optional deps) into the function. */
const copied = new Set();
const copyPackage = (name, fromDir) => {
  if (copied.has(name)) {
    return;
  }
  const pkgJson = findPackageJson(name, fromDir);
  if (!pkgJson) {
    return; // optional dependency for another platform
  }
  copied.add(name);
  const dir = dirname(pkgJson);
  cpSync(dir, join(func, 'node_modules', name), { recursive: true });
  const pkg = JSON.parse(readFileSync(pkgJson, 'utf8'));
  for (const dep of [
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.optionalDependencies ?? {}),
  ]) {
    copyPackage(dep, dir);
  }
};
COPIED.forEach((name) => copyPackage(name, root));
console.log('> copied packages: %s', [...copied].join(', '));
if (!readdirSync(join(func, 'node_modules', '@libsql')).length) {
  throw new Error('No native @libsql/<platform> package installed');
}

writeFileSync(
  join(func, '.vc-config.json'),
  JSON.stringify(
    {
      handler: 'index.mjs',
      includeFiles: ['coach-notes/**', 'migrations/**'],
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
