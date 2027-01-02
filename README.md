# JotTrade

JotTrade is a private trading journal. You record or import trades, track funding and adjustments per trading account, review days and weeks, and read performance metrics.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.png">
  <img alt="Home: today, the result of the period and the last trades" src="docs/images/home-light.png">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/trades-dark.png">
  <img alt="Trades: the list by day, with one trade and its note at the side" src="docs/images/trades-light.png">
</picture>

The pictures use synthetic data.

- Product features, routes and verification: [docs/feature-map.md](docs/feature-map.md)
- Architecture and agent rules: [AGENTS.md](AGENTS.md)
- Metric definitions: [docs/metrics.md](docs/metrics.md)

## Requirements

- [Bun](https://bun.sh), at the version in `.bun-version`. The lockfile is `bun.lock`, and CI installs with Bun.
- Node.js, at the major version in `.nvmrc`. Vite and the build run on Node.

## Install

```bash
bun install --frozen-lockfile
npm run hooks:setup   # once per clone: scans each commit for secrets
```

## Database

Run `npm run db:setup` first:

```bash
npm run db:setup   # local PostgreSQL, this worktree's database, migrations, seed data, .env values
```

The isolated database workflow, the seeded users and the other `db:*` commands are described in [docs/development-database.md](docs/development-database.md). Do not point `DATABASE_URL` at production. "Environment variables" in [AGENTS.md](AGENTS.md) lists every server variable.

## Run

```bash
npm run dev      # Vite dev server on http://localhost:3000
```

## Verify

```bash
npm run test       # Vitest. Database tests skip unless their variables are set.
npm run typecheck  # tsc --noEmit
npm run quality    # The required gate
```

Run `npm run quality` before every commit. [docs/quality-gate.md](docs/quality-gate.md) describes what it checks.

## Build

```bash
npm run build    # Production build into .output (Nitro)
npm run serve    # Preview the production build
```

## Deployment

To run JotTrade on your own computer or server with Docker, follow [docs/self-hosting.md](docs/self-hosting.md).

The hosted JotTrade runs on Vercel. Production deploys run in GitHub Actions (`.github/workflows/deploy.yml`) on each release from `dev` into `main`: the E2E check, then build, then run the Drizzle migrations on the production database, then deploy the prebuilt output. Vercel does not auto-deploy `dev` or `main`. Pull requests still get Vercel preview deployments. Setup and rollback steps: [docs/owner-todo.md](docs/owner-todo.md).

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) takes you from a clone to a pull request. To report a security problem in private, read [SECURITY.md](SECURITY.md).

## Licence

JotTrade is free software under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). You can use, change and host it. If you let other people use a changed version over a network, you must offer them its source code.

The TradingView chart uses [Lightweight Charts™](https://github.com/tradingview/lightweight-charts), Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/, under the Apache License 2.0.

The licence covers the code. It gives no right to use the JotTrade name or logo for another product or hosted service.
