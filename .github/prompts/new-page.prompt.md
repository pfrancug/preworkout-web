---
description: 'Scaffold a new route page with correct imports, i18n, routing, and sidebar entry'
agent: 'agent'
argument-hint: "Page name and route path, e.g. 'StatsPage at /stats'"
---

Create a new page for this React SPA. Follow these steps:

1. **Create the page component** in `src/pages/` using this pattern:
   - Arrow function component (no default export — use named export)
   - `useTranslation()` hook for all user-facing strings
   - Path aliases and named imports only (no namespace/wildcard imports)
   - Wrap content in a container with consistent page padding
   - Keep the page file focused — extract sub-components into separate files, types into `src/types/` (use existing domain file or create a new one), hooks into `src/hooks/`, and constants into `src/constants/`

2. **Register the route** in [src/AppRoutes.tsx](../../src/AppRoutes.tsx):
   - Add a `<Route>` element inside `PageRoutes`
   - Add the route to the `PAGE_TITLE_KEYS` map in [src/components/AppLayout.tsx](../../src/components/AppLayout.tsx) with the matching i18n key
   - Per-person data: read the active person via `useActivePerson()` / the existing contexts, never hardcode `OWNER_ID`

3. **Add sidebar navigation** in [src/components/AppSidebar.tsx](../../src/components/AppSidebar.tsx):
   - Add the page to the appropriate nav group
   - Use a lucide-react icon

4. **Add i18n keys** in both locale files:
   - [src/i18n/locales/en/](../../src/i18n/locales/en/) — add to the relevant JSON file
   - [src/i18n/locales/pl/](../../src/i18n/locales/pl/) — add matching Polish translations

Follow the code style in [.github/copilot-instructions.md](../copilot-instructions.md).
