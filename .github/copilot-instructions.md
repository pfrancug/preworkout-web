# Project Guidelines

Local-only, single-user diet/fitness tracker: diary, calendar, calorie calculator, training (exercise library, plans, workout log, quick log), AI chat / reports / plan adjustment (local Ollama `qwen3.5:9b` by default, xAI Grok optional), people management, i18n (en/pl). Docs: [readme.md](../readme.md), [docs/FEATURES.md](../docs/FEATURES.md), [docs/setup.md](../docs/setup.md), [docs/LOCAL-AI.md](../docs/LOCAL-AI.md).

## Build and Check

```bash
npm run dev          # Vite dev server (frontend, proxies /api → :3001)
npm run dev:server   # Local API server (Hono + SQLite) on :3001, tsx watch
npm run dev:all      # Both in parallel
npm run build        # tsc -b + vite build
npm run typecheck    # tsc --noEmit (app, node, server configs)
npm run lint         # eslint --fix
npm run format       # prettier --write
npm run validate     # typecheck + lint
npm run import:owner # one-off import of the old Firebase export (dry run unless --confirm)
npm run setup:local  # one-step local setup (Ollama settings, model check, .env, DB backup, start)
npm run compare:models # manual model comparison on real data (read-only DB)
```

The app runs **only locally** (no Firebase, no Vercel, no deploy). Data lives in a SQLite file (`SQLITE_PATH`, default `data/preworkout.sqlite`).

**Always use `npm run` scripts** instead of invoking tools directly (e.g. `npm run lint` not `npx eslint .`, `npm run typecheck` not `npx tsc`). If no suitable script exists, add one to `package.json` first, then use it.

## Architecture

```
src/
  components/     # React components (PascalCase files)
    ui/           # shadcn/ui primitives (New York style, lucide icons)
    dataTable/    # TanStack Table wrappers
    charts/       # Recharts wrappers
  contexts/       # React Context — split: *Context.tsx (def), *Provider.tsx (impl), use*() hooks (useActivePerson, useSettings, useDataSet)
  hooks/          # Custom hooks (useCalendarData, useCalendarHandlers, useMobile, etc.)
  pages/          # Route pages, nested folders for settings/, admin/ (people dialogs), Calculator/, training/
  i18n/           # i18next — locales/{en,pl}/<namespace>.json + index.ts
  types/          # Shared types in types.ts
  constants/      # App constants (SCREAMING_SNAKE_CASE)
  lib/            # Utilities (cn(), date helpers, validation)
    api/          # Fetch client for the local API (settings, diary, calendar, people, training, reports, proposals, drafts…), barrel index.ts
  data/           # TanStack Table column definitions
  styles/         # globals.css (Tailwind), fullcalendar theme
server/           # Local Node API (Hono via @hono/node-server, run by tsx)
  index.ts        # Entry: env, DB open + migrations, routes
  db.ts           # Turso / libSQL connection + SQL migration runner
  repository.ts   # SQL queries per domain
  training/       # SQL for exercises, plans, workouts, proposals
  analytics/      # deterministic stats (no AI)
  ai/             # providers, tasks, prompts, tools, fact pack, reports, plan adjust, quick log
  routes/         # data, training, analytics, ai, reports, proposals, quickLog, drafts, system
shared/           # Pure types shared by src/ and server/
db/migrations/    # NNN_name.sql, applied on server start (schema_migrations table)
db/seeds/         # exercise seed generators + dataset attribution
docs/coach/       # coach method notes read by the AI
```

**Provider hierarchy** (top → bottom in `App.tsx`): data router (`createBrowserRouter` + `RouterProvider`, needed for `useBlocker`) → ActivePersonProvider → PersonScope (keyed by the active person; remounts) → SettingsProvider → DataProvider. Layout providers (`RightPanelProvider` → `SidebarProvider`) live in `AppLayout.tsx`.

**Data flow**: SQLite ↔ local API ↔ `@lib/api` (request/response; `subscribe*` helpers refetch after each mutation) ↔ Context providers with debounced saves (500ms). Client types use `Date` objects (`IRow`); stored types use `YYYY-MM-DD` strings (`IRowData`). All per-person data is keyed by the **active person id** from `useActivePerson()` (switcher in the sidebar header, persisted in `localStorage`); the owner is the fixed `OWNER_ID` (`people.id = 'owner'`). UI preferences are global.

## Code Style

- **TypeScript strict mode** — all strictness flags, no unused locals/params
- **Arrow functions only** (`func-style` eslint rule)
- **Named exports** — prefer `export const` over `export default` (exception: config files that require a default export)
- **Imports**: `type` keyword for type-only imports; sorted by simple-import-sort (types → external → internal → relative → side-effects)
- **Named imports only** — never use namespace/wildcard imports (`import { useState }` not `import * as React`)
- **JSX**: Always use curly braces for string props (`{'value'}` not `"value"`); sort props alphabetically (shorthand first)
- **Curly braces required** on all control-flow blocks
- **Blank line before return** statements

## File Organization

- **One component per file** — each React component gets its own `.tsx` file, named after the component
- **Keep files short** — if a file exceeds ~300 lines, split it into smaller modules. Extract sub-components, helpers, constants, and types
- **Types colocated per directory** — every directory with `.tsx`/`.ts` files keeps its own `types.ts` for interfaces and types used by files in that folder (e.g. `src/components/types.ts`, `src/components/calendar/types.ts`, `src/components/DataTable/types.ts`, `src/hooks/types.ts`, `src/pages/admin/types.ts`). Cross-cutting types shared across multiple directories go in `src/types/` grouped by domain
- **Zod schemas** stay colocated with the form component that uses them (exception to the types rule)
- **Hooks in `hooks/`** — custom hooks go in `src/hooks/`, one hook per file
- **Constants in `constants/`** — app constants go in `src/constants/`, grouped by domain
- **Utilities in `lib/`** — helper functions go in `src/lib/`, grouped by concern (date helpers, validation, formatting)

## Conventions

- **Path aliases**: `@components/*`, `@contexts/*`, `@hooks/*`, `@lib/*`, `@pages/*`, `@app-types/*`, `@constants/*`, `@data/*`, `@i18n`, `@styles/*`
- **Naming**: PascalCase components/files, camelCase functions, `I` prefix for data interfaces (`IRow`, `IPerson`), SCREAMING_SNAKE for constants
- **i18n**: All user-facing strings via `useTranslation()` with dot.notation keys — never hardcode text
- **Forms**: react-hook-form + zod schemas — define schema above the form component, use `zodResolver`
- **UI components**: Use shadcn/ui from `@components/ui/`; style with Tailwind + `cn()` utility
- **Icons**: lucide-react; activity icons via `ICON_MAP` / `ActivityIcon` component
- **Data helpers**: `save*` / `load*` / `subscribe*` in domain modules under `src/lib/api/` (e.g. `calendar.ts`, `settings.ts`), re-exported via the `@lib/api` barrel; server side SQL lives in `server/repository.ts` and `server/training/*.ts`
- **API**: local only, no auth (binds to `127.0.0.1`)
- **Date handling**: Convert to `YYYY-MM-DD` in local timezone to avoid UTC shifts
- **Special characters**: For dashes, bullets, and arrows in JSX/string literals, do not use raw Unicode glyphs — use constants from `@constants/display` and lucide icons instead:
  - `EM_DASH` — empty-value placeholders (table cells, inputs)
  - `EN_DASH` — range separators (time ranges, number ranges)
  - `HYPHEN` — date string delimiters (`split(HYPHEN)`), general separators
  - `MINUS` — negative number display (deficit values)
  - `<Dot>` from lucide-react — bullet separators (instead of `•`)
  - `<ArrowLeft>` from lucide-react — back navigation (instead of `←`)
- **No backward compatibility** — when removing features, do a clean removal (no legacy keys, no deprecated fallbacks) unless explicitly told to preserve backward compatibility

## Testing

- **No automated tests** — owner decision: do not write, fix or run tests; there is no test runner in the repo
- **Validation**: run `npm run typecheck` and `npm run lint` (or `npm run validate`); the pre-commit hook runs lint-staged + typecheck
