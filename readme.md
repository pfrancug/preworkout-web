<div align="center">

# PreWorkout

**Fuel Your Gains**

A local, single-user fitness & nutrition tracker with an AI assistant. Runs entirely on your own computer.

![React](https://img.shields.io/badge/React_19-61DAFB?style=flat&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript_5-3178C6?style=flat&logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat&logo=sqlite&logoColor=white)
![Vite](https://img.shields.io/badge/Vite_7-646CFF?style=flat&logo=vite&logoColor=white)

</div>

---

Track daily weight, calories and macros, log activities on a calendar, log workouts and training plans against a library of ~1,100 calisthenics and gym exercises, and get AI reports, plan adjustments, a quick log from shorthand notes and a chat assistant — locally from a **local model** (`qwen3.5:9b` via Ollama) or from xAI Grok, and on Vercel always from Grok. Numbers are computed by code; the model only interprets them. Vite frontend + Node API, one Turso database shared by local dev and production. The owner can keep profiles for other people (e.g. clients) and switch between them. English and Polish.

## Tech stack

| Layer    | Technology                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------ |
| Frontend | React 19, TypeScript 5, Vite 7, Tailwind CSS 4, shadcn/ui, Recharts, FullCalendar                |
| Backend  | Node API (Hono, tsx); locally on `127.0.0.1`, on Vercel as one function                          |
| Database | **Turso** / libSQL (same database locally and in production), SQL migrations in `db/migrations/` |
| AI       | AI SDK; local Ollama + `qwen3.5:9b` off Vercel, xAI Grok in production                           |
| i18n     | i18next (English, Polish)                                                                        |
| Quality  | TypeScript strict, ESLint, Prettier, Husky + lint-staged (no automated tests)                    |

## Docs

- [docs/setup.md](docs/setup.md) — install, `.env`, one-step setup script, running, database and backups, npm scripts, old Firebase export import
- [docs/FEATURES.md](docs/FEATURES.md) — pages, data model, API, training, statistics, AI tasks (code map)
- [docs/LOCAL-AI.md](docs/LOCAL-AI.md) — the local model, its settings, the AI pipeline, licenses of models and datasets
- [docs/coach/](docs/coach/README.md) — coach method notes the AI uses, with sources
- [db/seeds/README.md](db/seeds/README.md) — exercise library seed and dataset attribution
- [docs/research/](docs/research/) — local AI research and model comparison results
- [todo.md](todo.md) — open items; done items in [docs/done/](docs/done/README.md)

## License

Proprietary — &copy; 2025-2026 Piotr Francug HotCode. All rights reserved. See [LICENSE](LICENSE).
