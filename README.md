# Plate — AI Meal Tracker

[![CI](https://github.com/stevahnes/meal-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/stevahnes/meal-tracker/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/stevahnes/plate/graph/badge.svg?token=LSKBMJZX0K)](https://codecov.io/gh/stevahnes/plate)
[![Dependabot](https://img.shields.io/badge/dependabot-enabled-025E8C?logo=dependabot&logoColor=white)](https://github.com/stevahnes/meal-tracker/security/dependabot)

Frictionless meal logging. Snap a photo of your food (or a menu), add an optional note,
and an AI model estimates the nutritional profile — Calories, Protein, Carbs, Fats,
Cholesterol, and Fibre. Everything is stored in a Google Sheet that acts as a lightweight
database.

Built with **Next.js (App Router)**, **Tailwind CSS** + shadcn-style UI, the **Vercel AI SDK**
(`ai` + `@ai-sdk/openai`, using `gpt-5.4-mini`), **Google Sheets** via `googleapis`, **Recharts**,
and **Lucide** icons.

---

## Features

| Route      | Description                                                                                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `/`        | Home — a week-aware **Priorities** panel that surfaces only the macros drifting off their pro-rated pace (ceilings on track to exceed, floors falling behind) with plain next-step actions, a "remaining today" strip, the current weekly focus, and an AI meal suggestion. |
| `/add`     | The AI logger — upload a photo + notes + location, get an AI estimate, edit, and confirm before saving. Or switch to the "Frequent" tab to pick a saved food, key in an amount, and skip the AI call entirely. |
| `/log`     | Daily log grouped by meal type — each group carries a color + icon identity, cards show a headline calorie figure and a compact macro readout, and the day header has a goal-aware calorie ring + macro bars for all six macros. Navigate any past day with the date picker. |
| `/weekly`  | AI nutritionist recap of the completed week — wins, what cost you, and a single **objective, macro-aligned focus** for the coming week (e.g. "avg protein ≥ 140 g") that the Home/dashboard tracks live. May also propose adjusted daily targets. |
| `/goals`   | Set nutrition targets as floor/ceiling ranges (appends a new row to the `Goals` sheet), plus the **week plan** — stricter Mon–Thu, relaxed Sat–Sun, and a Friday decided by how the week is going. |
| `/foods`   | Manage the frequent-foods catalog — add a food manually, or check "save this as a frequent food" on the AI confirm screen after analyzing a photo. |
| `/trends`  | Recharts analytics — calorie line chart, stacked macro distribution, cholesterol and fibre area charts, and average metric cards for all six macros (7 / 14 / 30 days). |

The app **degrades gracefully**: without credentials it still renders with default goals and
clear setup banners, so you can explore the UI before wiring up services.

## Passcode lock

Set `APP_PASSCODE` (e.g. in Vercel's Environment Variables) to gate the entire app behind a
simple passcode screen at `/unlock`. A `proxy` (middleware) redirects any unauthenticated
request to the unlock page; on a correct passcode an httpOnly cookie is set (the raw passcode
is never stored — only a SHA-256 token). A **Lock** button in the nav clears the session.
Leave `APP_PASSCODE` unset to disable the lock entirely.

> Note: every meal log captures a **date & time** (prefilled with "now" when you open the
> logger, editable for late logging) in the confirmation step before saving.

---

## Getting started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy the example file and fill in your keys:

```bash
cp .env.example .env.local
```

```bash
# App lock (optional) — leave unset to disable the passcode gate
APP_PASSCODE=1234

# OpenAI (Vercel AI SDK)
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-5.5               # flagship vision; use gpt-5.4-mini to go cheaper
OPENAI_REASONING_EFFORT=medium    # minimal | low | medium | high | xhigh

# Google Sheets
GOOGLE_SHEET_ID=...                # the id in the spreadsheet URL
GOOGLE_SERVICE_ACCOUNT_EMAIL=...   # service-account@project.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

### 3. Run the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Google Sheets setup

1. Create a Google Cloud project and **enable the Google Sheets API**.
2. Create a **Service Account** and generate a **JSON key**.
3. From the JSON key, copy `client_email` → `GOOGLE_SERVICE_ACCOUNT_EMAIL` and
   `private_key` → `GOOGLE_PRIVATE_KEY` (keep the `\n` escapes and wrap it in quotes).
4. Create a Google Spreadsheet and copy its id from the URL into `GOOGLE_SHEET_ID`.
5. **Share the spreadsheet with the service-account email** and give it **Editor** access.

The app creates the two required tabs and their headers automatically on first write
(`ensureSheets()`), so you don't have to set them up by hand.

### Schema

**`Logs`** — one row per meal:

```
id | timestamp | date | meal_type | description | calories | protein_g | carbs_g | fats_g | cholesterol_mg | location | fibre_g
```

> `timestamp` is the authoritative UTC instant. `date` is a convenience label
> holding the local day the meal was logged on — the app doesn't group by it, and
> instead derives each meal's day from `timestamp` in whichever timezone you're
> viewing from, so totals stay correct across midnight and across timezones.

**`Goals`** — most recent row (by timestamp) is treated as active. Each macro is a
floor/ceiling range (`_min` / `_max`, where `0` means "no bound on that side"):

```
timestamp | calories_min | calories_max | protein_g_min | protein_g_max | carbs_g_min | carbs_g_max | fats_g_min | fats_g_max | cholesterol_mg_min | cholesterol_mg_max | fibre_g_min | fibre_g_max
```

**`Settings`** — a single-row document holding the live weekly plan: the tracked focus plus
the weekday/weekend split policy (JSON). The `week_split_json` column was appended later;
an older two-column sheet picks it up on the next write and reads as "split off" until then:

```
updated_at | active_focus_json | week_split_json
```

**`SavedFoods`** — the frequent-foods catalog. Macros are per `serving_size` of `serving_unit`
(e.g. per 100 of "g", or per 1 of "portion") — logging an amount scales them proportionally:

```
id | name | meal_type | location | serving_unit | serving_size | calories | protein_g | carbs_g | fats_g | cholesterol_mg | usage_count | last_used_at | created_at
```

---

## Week plan — weekday / weekend split

Off by default. When switched on at `/goals`, your daily goals are read as a **weekly
average** and the per-day targets are derived from them:

```
r = 1 + weekendBoostPct/100
weekday = 7 / (5 + 2r)   ×  base        weekend = r × weekday
```

Solving `5·weekday + 2·weekend = 7·base` means the **weekly calorie budget never moves** —
weekdays are tightened by exactly what the weekend is given. At the default +20%, a
1,800–2,200 kcal base becomes 1,703–2,081 Mon–Thu and 2,043–2,497 Sat–Sun, and the week
still totals 7 × 2,200. Because the budget is preserved, the Home "This week" pacing view
needs no adjustment at all.

The relaxation applies to the calorie band and the carb/fat/cholesterol ceilings. The
**protein and fibre floors are held every day** — a cheat day should cost calories, not
protein.

**Friday is the swing day.** It follows weekday targets unless Mon–Thu earned otherwise:

| Check | Default | Why |
| --- | --- | --- |
| Days logged | all 4 | With nothing logged, intake is 0, which would sail under any budget — Friday must not relax on an absence of evidence. |
| Calories | ≤ 100% of the Mon–Thu budget | On or under plan. |
| Protein | ≥ 95% of the Mon–Thu floor | A small shortfall is tolerated. |

All three thresholds are configurable. When Friday does relax, its ceiling is capped to
what the week actually has left (`7 × base − Mon–Thu actual − 2 × weekend`), floored at the
weekday ceiling so a relaxed Friday is never *stricter* than a strict one. So a week that
only just squeaked past the threshold opens Friday up by only the surplus it truly banked.

The current verdict shows as a badge on Home and `/log`, with one line explaining it, and is
fed to the AI coach and the weekly review so they judge each day against the target it was
actually held to.

---

## Seeding dummy data (dev only)

Once Sheets is configured, populate ~14 days of realistic sample meals to test reads,
the dashboard, and trends:

```bash
curl -X POST http://localhost:3000/api/seed
```

This endpoint is disabled when `NODE_ENV=production`.

---

## How the AI works

- **`analyzeMealImage`** (`src/app/actions/meals.ts`) — a Server Action that sends the
  (downscaled) image + notes to the configured model (`gpt-5.4-mini` by default) via
  `generateObject`, enforcing a `zod`
  schema so the result maps cleanly onto the `Logs` columns. Images are resized on the
  client (`src/lib/image.ts`) before upload to keep the payload small.

The model id and reasoning effort are centralized in `src/lib/ai.ts` and configurable via
`OPENAI_MODEL` and `OPENAI_REASONING_EFFORT`.

---

## Project structure

```
src/
  app/
    page.tsx              # Home — week-aware Priorities panel
    add/page.tsx          # AI logger
    log/page.tsx          # Daily log
    goals/page.tsx        # Goal settings
    trends/page.tsx       # Recharts analytics
    weekly/page.tsx       # AI weekly recap + macro-aligned focus
    actions/              # Server Actions (meals, goals, weekly)
    api/seed/route.ts     # Dev-only sample data seeder
    error.tsx, loading.tsx
  components/
    ui/                   # shadcn-style primitives (button, card, input, ...)
    dashboard/, add/, log/, goals/, trends/, weekly/
    macro-ring.tsx        # goal-aware calorie ring + macro bars (reused across pages)
  lib/
    sheets.ts             # Google Sheets read/write service
    ai.ts                 # OpenAI provider + model config
    data.ts               # Safe data loader (catches Sheets errors)
    nutrition.ts          # Aggregation helpers
    weekly.ts             # Week math + deterministic weekly stats + focus tracking
    insights.ts           # Pure week-pacing engine (powers the Home Priorities panel)
    goals.ts              # Floor/ceiling goal evaluation
    week-plan.ts          # Weekday/weekend split + the Friday strict-or-relaxed rule
    meal-types.tsx        # Per-meal-type icon + accent color identity
    types.ts, macros.ts, image.ts, utils.ts
```

---

## Scripts

```bash
npm run dev      # start the dev server
npm run build    # production build (type-checks the project)
npm run start    # serve the production build
npm run lint     # ESLint
```
