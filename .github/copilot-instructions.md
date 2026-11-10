# Project Guidelines

Diet/fitness tracking SPA with trainer features, calendar, AI chat, and i18n (en/pl).

## Build and Test

```bash
npm run dev          # Vite dev server (frontend, proxies /api → :3001)
npm run dev:server   # Local API server (Hono + SQLite) on :3001, tsx watch
npm run dev:all      # Both in parallel
npm run build        # tsc -b + vite build
npm run typecheck    # tsc -b (no emit)
npm run lint         # eslint --fix
npm run format       # prettier --write
npm test             # Vitest — unit/component/rules tests
npm run test:watch   # Vitest in watch mode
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
  contexts/       # React Context — split: *Context.tsx (def), *Provider.tsx (impl), use*() hooks (useAuth, useSettings, useDataSet)
  hooks/          # Custom hooks (useCalendarData, useCalendarHandlers, useMobile, etc.)
  pages/          # Route pages, nested folders for settings/ and trainer/
  i18n/           # i18next — en.ts + pl.ts in locales/
  types/          # Shared types in types.ts
  constants/      # App constants (SCREAMING_SNAKE_CASE)
  lib/            # Utilities (cn(), date helpers, validation)
    api/          # Fetch client for the local API (settings, diary, calendar, categories, messages), barrel index.ts
  data/           # TanStack Table column definitions
  styles/         # globals.css (Tailwind), fullcalendar theme
server/           # Local Node API (Hono via @hono/node-server, run by tsx)
  index.ts        # Entry: env, DB open + migrations, routes
  db.ts           # better-sqlite3 connection + SQL migration runner
  repository.ts   # SQL queries per domain
  routes/         # data.ts (REST CRUD /api/people/:personId/...), grok.ts (POST /api/ai/grok)
shared/           # Pure types shared by src/ and server/
db/migrations/    # NNN_name.sql, applied on server start (schema_migrations table)
```

**Provider hierarchy** (top → bottom in `App.tsx`): BrowserRouter → SettingsProvider → DataProvider. Layout providers (`RightPanelProvider` → `SidebarProvider`) live in `AppLayout.tsx`.

**Data flow**: SQLite ↔ local API ↔ `@lib/api` (request/response; `subscribe*` helpers refetch after each mutation) ↔ Context providers with debounced saves (500ms). Client types use `Date` objects (`IRow`); stored types use `YYYY-MM-DD` strings (`IRowData`). All owner data is keyed by `OWNER_ID` (`people.id = 'owner'`).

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
- **Types colocated per directory** — every directory with `.tsx`/`.ts` files keeps its own `types.ts` for interfaces and types used by files in that folder (e.g. `src/components/types.ts`, `src/components/calendar/types.ts`, `src/components/DataTable/types.ts`, `src/hooks/types.ts`, `src/pages/trainer/types.ts`). Cross-cutting types shared across multiple directories go in `src/types/` grouped by domain
- **Zod schemas** stay colocated with the form component that uses them (exception to the types rule)
- **Hooks in `hooks/`** — custom hooks go in `src/hooks/`, one hook per file
- **Constants in `constants/`** — app constants go in `src/constants/`, grouped by domain
- **Utilities in `lib/`** — helper functions go in `src/lib/`, grouped by concern (date helpers, validation, formatting)

## Conventions

- **Path aliases**: `@components/*`, `@contexts/*`, `@hooks/*`, `@lib/*`, `@pages/*`, `@app-types/*`, `@constants/*`, `@data/*`, `@i18n`, `@styles/*`
- **Naming**: PascalCase components/files, camelCase functions, `I` prefix for data interfaces (`IRow`, `ITrainerConnection`), SCREAMING_SNAKE for constants
- **i18n**: All user-facing strings via `useTranslation()` with dot.notation keys — never hardcode text
- **Forms**: react-hook-form + zod schemas — define schema above the form component, use `zodResolver`
- **UI components**: Use shadcn/ui from `@components/ui/`; style with Tailwind + `cn()` utility
- **Icons**: lucide-react; activity icons via `ICON_MAP` / `ActivityIcon` component
- **Data helpers**: `save*` / `load*` / `subscribe*` in domain modules under `src/lib/api/` (e.g. `calendar.ts`, `settings.ts`), re-exported via the `@lib/api` barrel; server side SQL lives in `server/repository.ts`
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

- **Validation order**: Always run `npm run typecheck` and `npm run lint` before running tests. Fix any errors before proceeding to test execution
- **Unit tests**: Colocated with source files (`*.test.ts`/`*.test.tsx`). Vitest + React Testing Library + jsdom
- **Test files import explicitly**: `import { describe, expect, it } from 'vitest'` (vitest globals are enabled but explicit imports preferred)
- **Mock pattern**: Use `vi.mock()` at the top of the file; mock the data layer as `@lib/api`
- **No test-only exports**: Don't export functions solely for testing. Test through the public API
