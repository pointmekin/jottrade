# AGENTS.md

This file provides guidance to coding agents working in this repository.

## Commands

Install with `bun install --frozen-lockfile` (the lockfile is `bun.lock`; CI uses Bun). `.bun-version` and `.nvmrc` pin the Bun and Node versions. Run `npm run db:setup` before `npm run dev`.

- `npm run dev` starts Vite on port 3000.
- `npm run build` creates a production build.
- `npm run serve` previews the production build.
- `npm run test` runs the Vitest suite.
- `npm run lint`, `npm run format`, and `npm run check` use Biome.
- `npm run typecheck` runs `tsc --noEmit`.
- `npm run lint:sonar` runs the SonarJS rules (the SonarLint analyzer) through ESLint.
- `npm run doctor` runs React Doctor on the whole project.
- `npm run icons` draws the favicon and the app icons from `src/lib/brand-mark.ts`.
- `npm run share-image` draws `public/share.png`, the picture of a link to the landing page. Run it after a change to its title or to the mark.
- `npm run hooks:setup` turns on the secret scan before each commit. Run it once per clone. See "Secret scan" in [docs/quality-gate.md](docs/quality-gate.md).
- `npm run quality` runs the quality gate. See "Quality gate".
- `npm run verify` runs the critical-flow checks: a disposable seeded database, the production build, a client bundle check, database isolation tests and the Playwright suite in `e2e/`. Run `npx playwright install chromium` once first.
- `npm run proof` runs this checkout's own app with invented data, and takes the before and after pictures of a UI change. A pull request that changes rendered UI must show them. Read [.claude/skills/verify-jottrade/SKILL.md](.claude/skills/verify-jottrade/SKILL.md) first.
- `npm run skills:check -- <OpenCode model>` asks OpenCode the questions with known answers, with the skills in `skills/`. Run it after a change to a skill or to a tool in `src/ai/`. See "Skills" in [docs/ai-tools.md](docs/ai-tools.md).
- `npm run db:setup`, `db:server`, `db:dev:migrate`, `db:seed`, `db:reset`, `db:drop`, `db:check`, and `db:list` manage the isolated local database. They refuse unsafe targets. See [docs/development-database.md](docs/development-database.md).
- `npm run db:generate`, `npm run db:migrate`, `npm run db:push`, `npm run db:pull`, and `npm run db:studio` call `drizzle-kit` directly, with no safety guard. Use them only against an isolated database.
- `npm run image:check <image>` starts servers from a Docker image and checks what the self-hosting guide promises. It needs Docker. See "Image check" in [docs/quality-gate.md](docs/quality-gate.md).
- Production deploys run in GitHub Actions, not from a local command. See "Deployment".

## Architecture

This is a TanStack Start full-stack application built on Vite 7. It uses:

- TanStack Router v1 for file-based, type-safe routing.
- TanStack React Query v5 for client data fetching and server-state management.
- Better Auth v1 with email/password and Google OAuth.
- PostgreSQL through Neon serverless and Drizzle ORM.
- React 19, Tailwind CSS v4, shadcn/ui in the new-york style, and Recharts.
- Zod and React Hook Form for validation and forms.
- Biome for linting and formatting.
- Nitro for the server build, deployed on Vercel.

### Deployment

The hosted app deploys to Vercel. `vite.config.ts` builds the server with Nitro. `.github/workflows/deploy.yml` runs on each release into `main` that changes more than documentation: the E2E check, then `vercel build`, then `drizzle-kit migrate` on the production database, then `vercel deploy --prebuilt --prod`. A failed E2E check or build does not migrate, and a failed migration does not deploy. `.github/workflows/migrate-dev.yml` applies new migrations to the shared Neon `dev` database, which all previews use, after they merge into `dev`. `vercel.json` turns off Vercel's Git auto-deploy for `dev` and `main`; pull requests still get preview deployments. Migrations have no down step, so a new migration must work with the code that is live before it. Owner setup: [docs/owner-todo.md](docs/owner-todo.md).

People also host JotTrade themselves. The `Dockerfile` builds a Node server with `DATABASE_DRIVER=pg`, and `scripts/docker/start.ts` checks the settings, migrates and starts it. `self-host/` holds the files that the owner of a server uses, and [docs/self-hosting.md](docs/self-hosting.md) is the guide. A new server variable or a new outgoing request must update both. `.github/workflows/release.yml` publishes the image for a version tag.

### Routing

Routes live in `src/routes/`. Underscore-prefixed directories are route groups; `_authenticated/route.tsx` applies the authentication guard. `src/routeTree.gen.ts` is generated and must not be edited manually.

- `__root.tsx` defines the root layout, sidebar, theme provider, and development tools.
- `_authenticated/` contains protected home, trades, trade detail (`trades_.$tradeId.tsx`), calendar, strategies, reviews, and settings routes. `dashboard.tsx`, `journal.tsx`, `journal_.$tradeId.tsx` and `profile.tsx` only redirect the old addresses.
- `_unauthenticated/` contains sign-in and sign-up routes.
- `api/` contains API route handlers, including Better Auth endpoints.
- `mcp.ts` is the address for AI tools, and `[.]well-known.$.ts` tells them how to sign in. Both have only server handlers. `_authenticated/connect.tsx` is the page where the trader agrees.
- `index.tsx` is the public landing page, and `ai-tools.tsx` is the public page for AI tools. `vite.config.ts` lists both, and the build makes them.
- `llms[.]txt.ts`, `robots[.]txt.ts` and `sitemap[.]xml.ts` give the files for automatic tools, with the address of the server.

The guard runs on the client: unauthenticated visitors to protected routes are redirected to `/sign-in`.

### Server functions

Backend operations live in `src/server/` as TanStack Start `createServerFn` functions. Client components call them through TanStack Query. Keep database schema and relations in `src/db/` (`schema.ts` re-exports `trading-schema.ts`, `review-schema.ts`, `broker-schema.ts`, `prop-schema.ts`, `trading-session-schema.ts`, `chart-preference-schema.ts` and `ai-connection-schema.ts`). Import the client as `@/db` (`src/db/index.ts`). `DATABASE_DRIVER` selects the transport: empty or `neon` uses Neon HTTP (production); `pg` uses node-postgres through `src/db/pg-transport.ts` for local PostgreSQL.

Key server modules include:

- `getTrades.ts` for trade queries.
- `homeActions.ts` for Home: today, the open trades, the focus and the latest trades.
- `findActions.ts` for the trade search in Find or ask.
- `getAnalytics.ts` and `getAdvancedAnalytics.ts` for trading analytics.
- `tradeActions.ts` for trade mutations, and `tradeBinActions.ts` for deleted trades: the list, a restore and "Delete now". A read of `trades` leaves them out with `positionRow`, `liveTrade` or `ownedTrade` (`src/db/trade-filter.ts`).
- `importActions.ts` for trade and adjustment imports, import history, and batch undo, and `importFormatActions.ts` for the saved matchings of CSV files.
- `tradeRiskActions.ts` for original-risk corrections.
- `reviewActions.ts`, `reviewPreferenceActions.ts`, `reviewQueueActions.ts`, and `tradeReviewActions.ts` for daily and weekly reviews.
- `calendarActions.ts`, `imageActions.ts`, and `commandIntentActions.ts` for the calendar, trade screenshots, and the command palette fallback.
- `strategyActions.ts` for strategy queries and mutations.
- `portfolioActions.ts` for trading accounts, `accountArchiveActions.ts` to archive one and use it again, and `cashFlowActions.ts` for deposits, withdrawals and adjustments.
- `propEntryActions.ts` for the fees and payouts of a prop account.
- `savedViewActions.ts` for saved analysis views, `tradingSessionActions.ts` for the sessions of the trader, and `savedSymbolActions.ts` for the contracts that new trades start with.
- `tradeTemplateActions.ts` for the trade templates, and the one that new trades of an account start with.
- `candleActions.ts` for the price candles around one trade, and `chartPreferenceActions.ts` for the chart that the trader chose.
- `brokerActions.ts` for Exness and Binance connections and sync. The broker clients, key encryption and sync live in `src/broker/`; `brokerProviders` in `src/broker/sync.ts` lists the brokers.
- `aiConnectionActions.ts` for the AI tools that a trader connected. The sign-in plugins, the connections and the tools live in `src/ai/`; the tools call the reads in `src/db/`, so they give the numbers of the pages.

`setupActions.ts` is the one public server function: which optional services this server has.

Every other server function starts with `createServerFn(...).middleware([authMiddleware])` (`src/server/auth-middleware.ts`) and reads the user from `context.userId`. A POST validates its input with `.validator()`. A test in `src/test/server-boundaries.test.ts` enforces these rules; see "Server boundaries" in [docs/quality-gate.md](docs/quality-gate.md). Pure logic (metrics, CSV parsing, search params) lives in `src/lib/` with tests in `src/test/`.

### Database

The core tables are:

- `user`, `session`, `account`, and `verification`, managed by Better Auth.
- `portfolios`, which represent multiple trading accounts per user.
- `trades`, which store entries, exits, P&L, original risk, notes, psychology fields, screenshots, and import identity.
- `cash_flows`, which store deposits, withdrawals, and adjustments.
- `prop_entries`, which store what a trader pays to a prop firm and gets from it. This money is outside the account, so no balance or metric reads it.
- `strategies`, which represent trading setups and patterns.
- `import_batches` and `import_identities`, which record reconciled import batches. `import_formats` stores the columns that a trader matched for a CSV file.
- `review_periods`, `review_source_trades`, and `review_source_cash_flows`, which store reviews and their frozen sources.
- `saved_views`, which store named analysis scopes.
- `saved_symbols`, which store the contract of a symbol for new trades. A trade keeps its own copy in its snapshots.
- `trading_session_settings`, which store the list of trading sessions of a trader, one list for all accounts.
- `chart_preferences`, which store the chart that a trader chose for the trade page, one choice for all trades.
- `trade_templates` and `trade_template_defaults`, which store parts of "Log trade" under a name, and the template that new trades of an account start with. A trade keeps no link to its template.
- `broker_connections`, `broker_deals` and `broker_position_prices`, which store an encrypted broker key, the deals that the broker reported, and the last price of each open position. `trade_candles` stores the prices around one trade.
- `ai_connections` and `ai_connection_accounts`, which store the AI tools that can read the journal and the accounts that the trader chose. Better Auth owns `jwks` and the `oauth_*` tables. The end of a connection deletes its row, and its tokens go with it.

Migrations live in `drizzle/`.

### Feature map

[docs/feature-map.md](docs/feature-map.md) lists routes, entry points, user flows, data ownership, and how each feature is verified. A feature change must update `docs/feature-map.md` in the same pull request.

### Authentication

Better Auth is configured in `src/lib/auth.ts` for the server and `src/lib/auth-client.ts` for the client. Access client session state through `authClient.useSession()`. Auth API routes are mounted under `/api/auth/*`.

### Design

[DESIGN.md](DESIGN.md) is the only design source: colour, type, density, charts and words. [docs/design/structure.md](docs/design/structure.md) says which page answers which question, and where a new feature goes. [docs/design/screens/](docs/design/screens/README.md) shows each page. Read them before a UI change. When a screen and an issue disagree, the issue is right.

Before you write or change text that a trader reads, on a page or in the app, read [.claude/skills/write-copy/SKILL.md](.claude/skills/write-copy/SKILL.md).

### Components

Shared shadcn/ui primitives live in `src/components/ui/`. Product components are grouped by feature under `src/components/`. Add shadcn components with `pnpx shadcn@latest add <component>` and preserve the existing new-york style.

- `src/components/home/` contains the parts of Home. `src/components/insights/` contains the pages of Insights.
- `src/components/dashboard/` contains the risk metrics, the findings and the chart theme that Insights uses.
- `src/components/journal/` contains the trade table, filters, import flow, detail sheet, and entry form.
- `src/components/calendar/` contains the trading calendar.
- `src/components/strategies/` contains strategy management.
- `src/components/reviews/` contains daily and weekly reviews.
- `src/components/prop/` contains the fees and payouts of a prop account.
- `src/components/broker/` contains the broker connection settings, the sync notice and the review dialog.
- `src/components/account/` contains the account menu and account dialogs.
- `src/components/command-palette/` contains Find or ask, the `Cmd/Ctrl+K` command palette.
- `src/components/app-sidebar.tsx` and `src/components/bottom-nav.tsx` provide primary navigation; `src/components/app-page-header.tsx` is the bar of every page. Import a section title from `section-heading.tsx`, which does not load the bar.

Use the `@/*` alias for imports from `src/`.

### Skills for a trader

`skills/` holds the methods that a trader gives to an AI tool. They are product files, not instructions for a change to this code.

## Repository conventions

- Use Biome for linting and formatting. ESLint runs only the SonarJS rules in `eslint.config.js`; do not add other ESLint rules or Prettier.
- Reuse the existing Better Auth session flow and keep auth API routes under `/api/auth/*`.
- Apply authentication at the route-layout level for protected screens.
- Preserve strong TypeScript types across server functions, query results, forms, and database operations.
- Keep secrets out of source control.
- Start a branch from `origin/dev`, and open its pull request into `dev`. Only a release goes into `main`, and it deploys production. Open a release pull request only when the owner asks. See "Release" in [docs/workflows.md](docs/workflows.md).
- Follow [docs/workflows.md](docs/workflows.md) for an implementation, a debugging task or a migration. Record a repeated correction there.

## Quality gate

Run `npm run quality` once, after the last change and before you open or update a pull request. While you work, run only `npm run typecheck` and the tests of the files that you changed. The task is not done until the gate passes. [docs/quality-gate.md](docs/quality-gate.md) describes what it checks.

- `tsc --noEmit` and Vitest check the whole project.
- Biome, SonarJS and React Doctor check the files changed since `BASE` (default `origin/dev`). `dev` still has older findings, so a file you touch must be clean when you finish.
- `quality`, `verify` and the build of `proof` run one at a time on one computer. When another checkout has the lock, the command waits. Run it in the background, and do not stop the other check.
- CI runs the same gate on every pull request (`.github/workflows/quality.yml`), with `BASE` set to the pull request base.
- CI also runs the **Build** check (Vercel-preset build and client bundle check) on every pull request. The **E2E** check (`npm run verify`) runs on `main` before each deploy, not on a pull request. The **Image** check runs only when a change touches the image, its setup or the migrations. Do not update a branch only because `dev` moved. Because no pull request runs E2E, run `npm run verify` before you report a change to a critical flow as done: sign-in, account switching, trade create/edit/delete, import, or dashboard, calendar and strategy totals. See "Critical-flow verification" in [docs/quality-gate.md](docs/quality-gate.md).
- The `dev` and `main` rulesets require a pull request and the `Quality` and `Build` checks. See "Branch protection" in [docs/quality-gate.md](docs/quality-gate.md).

Fix the cause of a finding. Do not suppress a rule or change a threshold to pass the gate. If a finding is a false positive, suppress it on that line with a reason, and say so in the pull request.

## Code style

- Reuse the domain `as const` objects in `src/lib/trade.ts`, `src/lib/account.ts` and `src/lib/account-entry.ts`. Do not write `"LONG"`, `"CLOSED"` or other domain strings inline.
- Put a query key in `QueryKey` (`src/lib/query-keys.ts`) before you use it.
- Default to no comment. Write one only for a reason the code cannot show: a business rule, an external constraint, or a workaround.
- Keep a component to one job. Biome fails a function above 120 lines, and SonarJS fails a file above 400 lines (500 for tests).
- A component reads shared state (account, currency) from its hook, not from props passed down.
- `src/server/` files export only `createServerFn` or `createMiddleware` results and types. Put a helper they share in a server-only module: `src/lib/auth.ts` for the session, `src/db/` for queries.
- Client code (components, hooks, routes, `src/lib/`) never imports `src/ai/`, `src/broker/`, `src/db/`, `src/lib/auth.ts`, `src/lib/gcp.ts` or a database driver. Call a server function instead. `import type` is allowed. `scripts/quality/server-only.ts` lists these modules; the build fails on a violation.

## Environment variables

`.env.example` lists the variables. `npm run db:setup` fills the database and auth values for local work ([docs/development-database.md](docs/development-database.md)); never point a local checkout at production.

- `DATABASE_URL`: required. Server-only; never use a `VITE_` prefix.
- `DATABASE_DRIVER`: optional. `neon` (default) or `pg`.
- `BETTER_AUTH_SECRET`: required in production. `BETTER_AUTH_URL`: required in production (the reset link in the email starts with it).
- `AI_CONNECTIONS`: optional. `off` (default) or `on`. Another value stops the start. `on` needs an HTTPS or loopback `BETTER_AUTH_URL`.
- `SIGN_UP_MODE`: optional. `open` (default), `first` (only the first person) or `closed`. Another value stops the start.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: optional, Google sign-in. An optional service without all its values is hidden (`src/lib/server-setup.ts`).
- `GCP_BUCKET_NAME`, `GCP_SERVICE_ACCOUNT_KEY`: trade screenshots.
- `GEMINI_API_KEY`: optional command palette fallback.
- `RESEND_API_KEY`, `EMAIL_FROM`: required in production for password reset emails (Resend). `RESEND_API_URL`: optional, another API address for tests. Without the first two, "Forgot password?" says that the server cannot send email; development writes the reset link to the server log.
- `CRON_SECRET`: required on Vercel for the daily broker sync. The Docker image makes one when it has none. `EXNESS_API_URL`, `BINANCE_API_URL`: optional, another API address for tests.
- `DATABASE_URL_POOLER`: not read today.

In a deployment, set them in the Vercel project environment, not in source control.
