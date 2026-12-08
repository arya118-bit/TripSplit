# TripSplit — Collaborative Route Planning & Fair Expense Splitting

TripSplit is a full-stack collaborative travel workspace built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, **Supabase (Auth + PostgreSQL + RLS)**, **Leaflet (OpenStreetMap)**, and **Recharts**. It brings multi-stop itinerary routing, nested daily sightseeing, real-time group budgeting, and deterministic integer-paise expense splitting into one unified workspace.

> **Instant Evaluator Sandbox:** Visit **`/demo`** to explore a complete, interactive, clearly labelled **Sample Demo Trip (*Deccan & Nilgiri Highland Circuit*)** without creating an account or touching the database. Switch member perspectives, add/edit/delete expenses in-memory, trigger 50% / 75% / 90% / 100% / over-budget alerts, inspect inline *"Why is this my balance?"* explanations, and export a **Trip Wrapped** PNG card or text summary.

---

## Key Features

### 1. Hierarchical Route Planning & Interactive Map
- Plan sequential major destination stops (cities/regions) with insertion between existing stops, drag/reorder, deletion, and automatic consecutive route-leg reconciliation.
- Nest day-wise sightseeing attractions, restaurants, and activities inside each major stop without cluttering the main route map.
- Interactive **Leaflet / OpenStreetMap** map with per-leg travel modes (`car`, `train`, `bus`, `flight`, `bike`, `walk`, `ferry`, `other`) and cached route geometry via `/api/route-geometry` and `/api/geocode`.

### 2. Smart Budget Pulse
- Trip admins can set and update the total trip budget with optimistic concurrency protection (`updated_at` verification).
- Live calculation of **total budget**, **amount spent** (with fixed vs. regular split), **remaining / overspent amount**, **percentage used**, and **highest-spending category**.
- Visual progress bar with milestone tick markers and automatic deterministic alerts at **50%**, **75%**, **90%**, **100%**, and **over-budget (>100%)** using exact integer comparisons (`spent * 100 >= budget * threshold`).
- Instant toast notifications whenever adding or editing an expense crosses a new budget threshold.

### 3. Destination-wise Expense Intelligence
- Associate every expense with a **major destination stop**, a **travel leg**, or keep it as a trip-wide general expense (no double-counting).
- Automatic per-destination totals, category breakdowns within each destination, and a **Most Expensive Destination** callout and badge.
- One-click filtering (`Filter →`) from **Overview** and **Insights** directly into the **Expenses** ledger pre-filtered to that destination.

### 4. Fairness Ledger (`"Why is this my balance?"`)
- Every monetary value is calculated deterministically in **integer paise** (`1 unit = 100 paise`)—never via floating-point math or an LLM.
- Timestamp-aware participation rules based on each member's `joined_at` and `left_at` timestamps:
  - **Late joiners** are automatically excluded from earlier expenses (`joined_later`).
  - **Early exits** are automatically excluded from later expenses (`left_earlier`), while historical shares remain immutable.
  - **Admin overrides** allow explicitly including a member when agreed upon.
  - Supports **equal splits** (exact `+1 paisa` remainder distribution), **exact custom splits** (strict sum validation), **selected subsets** (`not_in_split`), and **payer-paid-for-others** (`paid_for_others`).
- Greedy debt-simplification engine eliminates circular debts (`A → B → C → A`) and guarantees **at most `N − 1` transfers**.
- Inline expandable **`"Why is this my balance?"`** accordion on every member card showing the exact formula (`Paid − Share = Net`), itemized paid bills, included shares, excluded bills with reasons, and settlement transfers (plus a full modal view).

### 5. Trip Wrapped (Factual Trip Recap & Export)
- Generates a strictly factual summary from stored trip rows (zero invented metrics): total group spend, fixed vs. regular split, individual contributions & percentages, most expensive destination, highest-spending category, largest single bill, day-wise spending highlights & peak day, itinerary/sub-location/travel-mode stats, and final settlement plan.
- Automatically highlights completed trips (past `end_date`) with a live-preview mode for ongoing trips.
- Built-in **Copy Summary**, **Export `.TXT`**, and **Download Card (`.PNG` rendered via XML-escaped SVG + Canvas, with `.SVG` fallback)**.

### 6. Group Membership & Shareable Invite Links
- Shareable join URLs (`/trips?join=CODE`) that survive authentication redirects through `/login?next=...` and pre-fill the Quick Join form.
- Admin trip-edit modal (`title`, `origin`, `destination`, `start_date`, `end_date`, `currency`, `budget`, `description`), custom member exit timestamps (`left_at >= joined_at`), member reactivation, and manual sync refresh.

### 7. Optional AI Travel Assistant
- Server-side multi-provider itinerary & suggestion routes (`/api/ai/itinerary`, `/api/ai/suggestions`, `/api/ai/providers`) supporting OpenAI, Anthropic, or Gemini when API keys are configured via server environment variables or encrypted user settings. **AI is never used for financial calculations.**

---

## Tech Stack

- **Framework:** Next.js 16.5.1 (App Router, `cacheComponents: true`), React 19.3.1
- **Styling:** Tailwind CSS v4 (`@tailwindcss/turbopack`), `lucide-react`
- **Database & Auth:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`) with Row Level Security (RLS) and atomic PostgreSQL RPCs
- **Maps & Charts:** Leaflet 1.9.4 (OpenStreetMap), Recharts 3.11.3
- **Testing:** Node.js built-in test runner (`node --test`)

---

## Local Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and supply your values (never commit `.env.local` or secrets):

```bash
NEXT_PUBLIC_SUPABASE_URL=          # Required for Auth & Supabase persistence
NEXT_PUBLIC_SUPABASE_ANON_KEY=     # Required (public RLS-scoped anon key)

# Optional: enable server-side AI Travel Assistant routes
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GEMINI_API_KEY=
GOOGLE_GEMINI_API_KEY=
AI_KEY_ENCRYPTION_SECRET=
```

> Without Supabase keys configured, sign-in displays a clear configuration notice while the **`/demo`** interactive sandbox remains fully usable.

### 3. Initialize the Supabase Database
Run the SQL schema and migrations in your Supabase SQL editor in order:
1. `supabase/schema.sql`
2. `supabase/migrations/002_trip_origin_and_stop_details.sql`
3. `supabase/migrations/003_table_grants.sql`
4. `supabase/migrations/004_expense_fixed_and_overrides.sql`
5. `supabase/migrations/005_atomic_trip_route_rpcs.sql`
6. `supabase/migrations/006_ai_assistant_tables.sql`
7. `supabase/migrations/007_hierarchical_sub_locations.sql`
8. `supabase/migrations/008_expense_route_leg_association.sql`

You can run `supabase/verify.sql` afterwards to verify tables, grants, triggers, and RPCs.

### 4. Run Development Server
```bash
npm run dev
```
Open `http://localhost:3000` (or `http://localhost:3000/demo` for the no-login sandbox).

---

## Verification & Testing

Run the full deterministic unit test suite:
```bash
npm test
```

Lint and build for production:
```bash
npm run lint
npm run build
```

Test suites cover:
- `src/lib/expenses/__tests__/expenseCalculations.test.mjs` — paise parsing, equal/exact splits, eligibility, totals
- `src/lib/expenses/__tests__/expenseCharts.test.mjs` — chart dataset aggregations
- `src/lib/expenses/__tests__/budgetPulse.test.mjs` — 50%/75%/90%/100%/exceeded alerts & threshold-crossing detection
- `src/lib/expenses/__tests__/tripWrapped.test.mjs` — completion states, factual recap metrics, text export, empty states
- `src/lib/expenses/__tests__/competitionEdgeCases.test.mjs` — late joiners, early exits, payer-for-others, uneven paise splits, circular debts, route insertion, historical immutability, and `/demo` dataset invariants
- `src/lib/settlements/__tests__/settlementEngine.test.mjs` — member balances & greedy debt simplification
- `src/lib/route/__tests__/routePlanner.test.mjs` — stop insertion, reorder, deletion & leg reconciliation
- `src/lib/maps/__tests__/routeGeometry.test.mjs` — distance formatting & schematic leg geometry
- `src/lib/ai/__tests__/aiIntegration.test.mjs` — itinerary schema & provider helpers

---

## Deterministic Algorithms & Concurrency

- **Money Math:** All currency inputs are parsed as decimal strings directly into safe integers (`paise`). Equal splits distribute `total % n` as `+1` paisa to the first `r` participants so `sum(shares) === amount_paise` strictly holds.
- **Debt Simplification:** Balances (`paid − share`) are verified to sum to `0` paise, partitioned into sorted creditors and debtors, and paired greedily (largest debtor with largest creditor) to eliminate cycles in at most `N − 1` transfers.
- **Concurrency Safety:** Atomic Supabase RPCs (`create_expense_with_shares`, `update_expense_with_shares`) keep expenses and shares consistent, while optimistic `updated_at` guards on trip details, trip budget, and expense updates detect concurrent edits/deletions and prompt an automatic refresh instead of silently overwriting another member's work.

## Notes & Scope
- Live multi-user persistence, real-time invites, and RLS enforcement require a configured Supabase project with all migrations (`002`–`008`) applied and signed-in accounts.
- Optional AI itinerary suggestions require configuring at least one LLM provider key in server environment secrets.
