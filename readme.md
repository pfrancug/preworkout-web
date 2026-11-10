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

## About

PreWorkout helps you stay on top of nutrition and training: track daily calories, macros and weight, log activities on a calendar, calculate calorie needs, and ask an AI assistant (xAI Grok or a local Ollama model) for advice based on your data.

It is a **local-only** tool: a Vite frontend plus a small Node API server on `127.0.0.1`, with all data in a SQLite file on disk. There is no login, no cloud backend and no deployment. The owner can also keep separate profiles for other people (e.g. clients) and switch between them.

> Available in **English** and **Polish**.

---

## Features

|     | Feature                | Description                                                                                   |
| --- | ---------------------- | --------------------------------------------------------------------------------------------- |
| 📊  | **Dashboard**          | Charts for weight, calories and protein trends, plus a today overview                         |
| 📓  | **Diary**              | Daily weight and macros with inline editing, sorting and multi-day management                 |
| 📅  | **Calendar**           | Activities with time ranges, notes and custom activity categories                             |
| 🧮  | **Calorie Calculator** | TDEE calculator based on the profile and activity level, with deficit targets                 |
| 🤖  | **AI Assistant**       | Streaming chat with Grok or a local model, code-computed facts + tools, history in SQLite     |
| 👥  | **People**             | `/admin` manages people (create, edit, delete); a sidebar switcher selects whose data you see |
| ⚙️  | **Settings**           | Profile of the active person, activity categories, preferences and language                   |

Code-oriented map: [docs/FEATURES.md](docs/FEATURES.md). Detailed setup: [docs/setup.md](docs/setup.md).

---

## Getting started

Requires **Node.js 24+**.

```bash
npm install
cp .env.example .env     # then set XAI_API_KEY
npm run dev:all          # Vite on http://localhost:5173 + API on 127.0.0.1:3001
```

`.env`:

```env
XAI_API_KEY=your-xai-key                  # needed only for the AI chat
# SQLITE_PATH=./data/preworkout.sqlite    # optional, default shown
# API_PORT=3001                           # optional
```

### Database

- SQLite file at `SQLITE_PATH`, default `data/preworkout.sqlite` (`data/` is git-ignored, created on first start).
- Schema migrations in `db/migrations/` are applied automatically when the server starts.
- Backup: stop the server and copy the `.sqlite` file (plus `-wal` / `-shm` if present).

### Importing the old Firebase export

A one-off CLI imports chosen parts of the owner's old export (`private-export/<date>/owner/users.json`) into SQLite. It is a dry run unless `--confirm` is passed and replaces only the selected parts:

```bash
npm run import:owner -- --all                      # dry run: show what would be imported
npm run import:owner -- --profile --diary --confirm
npm run import:owner -- --calendar --notes --dir private-export/<folder> --person owner --confirm
```

Parts: `--profile`, `--diary`, `--calendar` (entries + activity categories), `--notes`, or `--all`.

---

## Tech Stack

| Layer         | Technology                                                           |
| ------------- | -------------------------------------------------------------------- |
| Frontend      | React 19, TypeScript 5, Vite 7, Tailwind CSS 4                       |
| UI            | Radix UI, shadcn/ui (New York), Lucide icons, Recharts, FullCalendar |
| State & Forms | React Context, react-hook-form, Zod                                  |
| Backend       | Local Node server (Hono, tsx), bound to `127.0.0.1`                  |
| Database      | SQLite file on disk (better-sqlite3), SQL migrations in `db/`        |
| AI            | xAI Grok or Ollama (via AI SDK)                                      |
| i18n          | i18next (English, Polish)                                            |
| Code Quality  | ESLint, Prettier, Husky, lint-staged                                 |

---

## License

Proprietary — &copy; 2025-2026 Piotr Francug HotCode. All rights reserved. See [LICENSE](LICENSE).
