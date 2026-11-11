# Deploy Vercel bez AI (11.11.2026)

Gałąź `deploy/vercel-noai`: Turso (libsql, embedded replica), Hono jako funkcja Vercel (Build Output API), SPA statycznie, AI wyłączone flagą (`AI_ENABLED` / `VITE_AI_ENABLED`), hasło `APP_PASSWORD` z podpisanym ciasteczkiem, `npm run db:cloud` (migrate / copy-local / status). Szczegóły: `docs/deploy-vercel.md`.
