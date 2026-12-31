# CineBook Prep: Java 25 & Spring Boot 4.2

An interactive learning and interview-prep app that teaches Java 25 and Spring Boot 4.2 through a single
continuous project: a **BookMyShow-style movie ticket booking system** (`Movie`, `Theater`, `Screen`, `Show`,
`Seat`, `Booking`, `Payment`).

- **7 problem-first modules**, each taught in 8 sections: problem statement → naive implementation → failure scenario → internal mechanics → improved implementation → trade-offs → practical exercise → interview questions
- **Practical exercises** with acceptance criteria, starter code, step-by-step hints and a hidden reference solution
- **35 scenario quiz questions** ("spot the bug", "predict the output") with instant explanations, used as the warm-up for each exercise
- **37 curated references** (Spring docs, Baeldung, Vlad Mihalcea, Kleppmann, plus YouTube channel searches)
- **Interview Prep Hub** with **33 model answers** (elevator pitch, deep dive, code, follow-up trap), filters, search and self-rating
- **15-minute mock interview**: 5 random questions spread across modules, a countdown and a readiness summary
- **Progress synced to Neon Postgres** with optimistic UI, plus an **Add Custom Question** modal that writes to Neon and revalidates the cache

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Cache Components / PPR), React 19, TypeScript |
| UI | Tailwind CSS v4, soft light + dark themes (follows the OS, toggle in the top bar), Lucide icons, native `<dialog>`, `focusgroup` tabs (polyfilled), zero-dep Java highlighter |
| Database | Neon Serverless Postgres via `@neondatabase/serverless` (HTTP driver) |
| ORM / migrations | Drizzle ORM + drizzle-kit |

## Quick start

```bash
npm install
cp .env.example .env.local        # then paste your Neon connection strings (see below)
npm run db:push                   # create tables in Neon
npm run db:seed                   # load modules, quizzes, resources, interview questions
npm run dev                       # http://localhost:3000
```

Without `DATABASE_URL` the app still runs in **read-only demo mode**: content comes from the bundled seed
files and progress stays in the browser (the sync indicator shows "Local only").

### Creating the Neon database

**Option A: Neon Console**
1. Sign in at <https://console.neon.tech> and create a project. Pick **AWS Asia Pacific (Mumbai) `ap-south-1`**
   if your users are in India: it's the lowest-latency region for them and close to Vercel's `bom1` functions.
   The region can't be changed later.
2. Open **Connect**, copy the **pooled** connection string into `DATABASE_URL`, and (optionally) the direct
   one into `DATABASE_URL_UNPOOLED`.

**Option B: Neon CLI** (what this repo was set up with)
```bash
npm i -g neon@latest
neon login
neon init -y --agent claude-code --org-id <org-id> --project-id <project-id>   # writes .env.local + neon.ts
```

> The project linked in this repo (`soft-credit-59720406`) is in `ap-southeast-1` (Singapore).
> That works fine; create a new project in `ap-south-1` if you want Mumbai.

### Scripts

| Script | What it does |
|---|---|
| `npm run db:push` | Sync `src/db/schema.ts` to the database (fastest for dev) |
| `npm run db:generate` / `db:migrate` | Generate / apply versioned SQL migrations in `drizzle/` (use **either** push **or** migrate on a database) |
| `npm run db:seed` | Idempotent upsert of all seed content (safe to re-run; never touches your custom questions) |
| `npm run db:ping` | Connectivity check + row counts |
| `npm run db:studio` | Drizzle Studio |
| `npm run typecheck` / `npm run lint` | TypeScript / ESLint |

## Deploying to Vercel

1. Import the repo in Vercel and set `DATABASE_URL` (pooled), optionally `ADMIN_PIN`. You can also install
   the Neon integration from the Vercel Marketplace, which injects the variables for you.
2. Set the function region near your database (Project → Settings → Functions → e.g. `bom1` for Mumbai,
   `sin1` for Singapore).
3. Deploy. After re-seeding a live database, call `POST /api/revalidate` (with `x-admin-pin` if set).

## Install on your phone

The app is an installable PWA, so it needs no app store. Installing requires HTTPS, so deploy it first.

1. Open the deployed URL on the phone. Android (Chrome): menu → **Add to Home screen** / **Install app**.
   iPhone (Safari): Share → **Add to Home Screen**.
2. Open the installed app, tap the sync icon and switch to the profile key from your laptop.

Pages and diagrams work offline; the mock interview and adding questions need a connection. The offline
worker exists only in production builds (`npm run build` generates `public/sw.js`).

Progress syncs as one document and the newer copy wins, so if you study offline on one device while
changing progress on another, one set of changes is lost.

## How the low-latency data path works

```
Browser ──► Vercel edge (static shell + CDN cache) ──► Next.js function ──HTTPS──► Neon (HTTP driver)
              ▲                                          │
              └──── s-maxage=3600, SWR=86400 ────────────┘  'use cache' + cacheTag() data cache
```

- **No TCP pools in serverless:** every query is one HTTPS round-trip through `neon()`; multi-query reads
  use `db.batch()` (one round-trip, one transaction).
- **Prerendered pages:** the dashboard, interview hub and all 7 module pages are built into the static shell.
  Data functions in `src/lib/data.ts` are `'use cache'` scopes with `cacheLife('hours')` and tags
  (`modules`, `quiz-questions`, `curated-resources`, `interview-questions`, `module:<slug>`).
- **On-demand invalidation:** adding or deleting a question calls `revalidateTag(tag, { expire: 0 })`, so the
  next request re-reads Neon and the author sees their question immediately.
- **CDN headers:** `GET /api/modules` and `GET /api/interview-questions` send
  `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`. Note: `revalidateTag()` refreshes
  Next's cache but **does not purge copies already held by a CDN**; those refresh when `s-maxage` expires.
  The UI itself reads through the tagged caches, so it is always fresh after a write.
- **Progress is never cached** (`private, no-store`). The client updates state and `localStorage`
  instantly, then debounces a `PUT /api/progress` (and flushes on tab hide). On load the newer of local and
  server copies wins, so offline edits sync up later.

## API

| Method & path | Purpose |
|---|---|
| `GET /api/modules` | Modules with sub-topics and question counts (edge-cached) |
| `GET /api/interview-questions?difficulty=&category=&moduleId=&q=` | Filtered question bank (edge-cached) |
| `GET /api/mock-interview?count=5&category=` | Random questions, one per module first (`ORDER BY random()`), never cached |
| `GET /api/progress?userKey=` / `PUT /api/progress` | Read / upsert a user's progress document |
| `POST /api/questions` | Insert a custom `quiz` or `interview` question, then revalidate tags |
| `DELETE /api/questions?kind=&id=` | Delete a custom question (seeded ones are protected) |
| `POST /api/revalidate` | Revalidate every content tag |

Write endpoints require `x-admin-pin` when `ADMIN_PIN` is set.

## Data model

`src/db/schema.ts` (SQL in `drizzle/`):

- `modules(id, slug, order_index, title, summary, concept_markdown, java_code_snippet, file_name, lesson jsonb)`
- `quiz_questions(id, module_id → modules, question_text, code_snippet, options jsonb, correct_option_index, explanation, is_custom)`
- `curated_resources(id, module_id → modules, title, url, resource_type YOUTUBE|ARTICLE, source_name, duration_label, topic_focus)`
- `interview_questions(id, module_id → modules, difficulty EASY|MEDIUM|HARD, category, question, elevator_pitch, deep_explanation, code_snippet, followup_trap, is_custom)`
- `user_progress(id, user_key unique, completed_module_ids jsonb, completed_subtopics jsonb, quiz_scores jsonb, question_statuses jsonb, updated_at)`

Additions beyond the original spec: `completed_subtopics` (stores the sub-topic checkboxes), `is_custom`
(so re-seeding never deletes questions you added) and `topic_focus` on resources.

**Stable ids:** seeded quiz/resource ids are `moduleId * 100 + position`, interview ids are their position in
`src/content/interview-questions.ts`, and custom rows start at **100000**. Saved progress refers to these ids,
so **append** new seed questions instead of reordering them.

**Profiles:** progress is keyed by a profile key generated in the browser. Open the sync indicator in the
top bar to copy it or switch to another key (e.g. to continue on another device). Anyone who knows a key
can read and change that progress, so choose something hard to guess.

## Editing content

All curriculum content lives in `src/content/` as typed TypeScript:

- `module-1-core-java.ts` … `module-7-production.ts`: the `lesson` (problem, naive, failure, improved, tradeoffs, exercise;
  use `### ` headings there), concept markdown for the Internal mechanics section (`## ` headings become trackable sub-topics, `` ```diagram `` fences hold [Mermaid](https://mermaid.js.org) source, rendered as collapsible diagrams), project code, quiz, resources
- `interview-questions.ts`: the interview bank
- Section order, titles and guiding questions live in `src/lib/lesson.ts`. Section ids are part of saved progress, so don't rename them

Edit, then run `npm run db:seed`. (Upgrading a database from before lessons existed? Run `npm run db:push` first to add the `lesson` column.) YouTube references are channel-scoped **search** links (e.g. "Dan Vega
Spring Security JWT"), so they never break when a video is re-uploaded. Swap in direct video URLs if you prefer.

## Project structure

```
src/
  app/                    pages (/, /modules/[slug], /interview) + route handlers under app/api
  components/             UI: shell, tabs, modal, code block, quiz, interview hub, mock interview
  content/                seed content (modules, quizzes, resources, interview bank)
  db/                     Drizzle schema + Neon HTTP client
  lib/                    cached data access, cache tags, highlighter, sub-topic helpers
scripts/                  seed.ts, db-ping.mts
drizzle/                  generated SQL migrations
```
