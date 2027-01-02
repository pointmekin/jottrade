# Quality gate

`npm run quality` (`scripts/quality.sh`) is the gate that every change must pass before it goes into `dev`. CI runs the same script on every pull request as the **Quality** check (`.github/workflows/quality.yml`).

## Runtime and install

CI and local setup use the same runtime and the same frozen install:

| Item | Pinned by | CI step |
| --- | --- | --- |
| Bun | `.bun-version` (exact) | `oven-sh/setup-bun` with `bun-version-file: .bun-version` |
| Node (Vite and the build run on Node) | `.nvmrc` (major version) | `actions/setup-node` with `node-version-file: .nvmrc` |
| Dependencies | `bun.lock` | `bun install --frozen-lockfile` |

For a fresh checkout:

```sh
# Install the Bun version in .bun-version and the Node version in .nvmrc first.
bun install --frozen-lockfile
npm run quality
```

The gate prints a warning when the local Bun or Node version is not the pinned version.

## One heavy check at a time

On your computer, `npm run quality`, `npm run verify` and the build of `npm run proof` share one lock (`scripts/one-at-a-time.sh`). When another checkout runs one of them, the command prints what it waits for, and then starts by itself. This keeps the computer usable when several agents work at the same time.

- Do not stop the other check, and do not delete the lock file. The system releases the lock when the command ends, also after a crash.
- An agent must run these commands in the background, because the wait can be longer than the time limit of its shell.
- The lock file is `~/.local/state/agent-heavy-checks.lock`. It contains the last command that got the lock. Agent tools outside this repository can take the same lock. Such a tool sets `AGENT_HEAVY_LOCK_HELD=1` for the commands that it starts, so they do not wait for it.
- CI does not use the lock.
- Vitest uses at most 3 workers on your computer, and Playwright uses 2 workers everywhere. A direct `npx vitest run <file>` does not wait for the lock.

## What the gate checks

### Always, on the whole project

- `tsc --noEmit`: types across `src/`, `scripts/` and the config files. `tsc` is the native TypeScript 7 compiler, from the `@typescript/native` package. The `typescript` package stays on version 5, because `typescript-eslint` needs its JavaScript API.
- `vitest run`: all tests in `src/` and `scripts/` of this checkout (`include` in `vitest.config.ts`). A test in another folder does not run; `src/test/test-scope.test.ts` fails when one is tracked outside `e2e/`. The database integration tests skip unless their `*_TEST_DATABASE_URL` variables are set. The gate does not connect to a database.

### On the files changed since `BASE`

`dev` still has older Biome and React Doctor findings, so these tools check only the files that a change touches. A file that you touch must be clean.

- Biome (`biome check`) on every changed file. `biome.json` decides which files Biome checks.
- SonarJS (ESLint) on changed JS and TS files. `eslint.config.js` decides scope.
- React Doctor on changed JS and TS files. `doctor.config.json` decides scope.
- `bash -n` on changed shell scripts.

`BASE` is `origin/dev` locally. In CI it is the base commit of the pull request (or of the merge group).

The changed files are all of these, compared with the merge base of `BASE` and `HEAD`:

- committed, staged and unstaged changes (`git diff --name-status -z --no-renames <merge-base>`);
- untracked files that `.gitignore` does not exclude (`git ls-files --others --exclude-standard -z`).

The file lists go to the tools NUL-separated (`xargs -0`), so paths with spaces, quotes or non-ASCII characters stay intact. A rename counts as a deletion of the old path and an addition of the new path: the new path is linted, and the old path can still start a focused check. Deleted files are not linted; `tsc` and Vitest find code that used them.

`src/routeTree.gen.ts` is excluded from the file-scoped linters. TanStack Router generates it from `src/routes/` on every dev start and build, so a finding in it cannot be fixed by hand. `tsc` still checks it, and the build check below fails if the committed copy is out of date.

Shared UI primitives (`src/components/ui/`) are linted by Biome. The ESLint and React Doctor configs ignore that directory, so those tools skip the files.

### Nested worktrees

Coding agents can put full worktrees in `.claude/worktrees/`. Each check reads only the active checkout, so you do not have to remove them:

- Vitest: `include` in `vitest.config.ts`. This also covers the file names that `npm run verify` gives to Vitest.
- Biome, ESLint, React Doctor and git: `.claude/worktrees` is in `biome.json`, `eslint.config.js`, `doctor.config.json` and `.gitignore`.
- `tsc` skips folders that start with a dot, and Playwright reads only `e2e/`.

### Focused checks for tooling, config, shared UI and route changes

Some changes can break the build or the tooling without a change to application source. `scripts/quality/plan.ts` maps these paths to focused checks. The gate prints each check that it selects, with the paths that caused it.

| Changed path | Focused checks |
| --- | --- |
| `package.json`, `bun.lock` | build, lockfile, SonarJS on the whole project |
| `.bun-version`, `.nvmrc` | build, lockfile |
| `biome.json` | Biome config validation |
| `eslint.config.js` | SonarJS on the whole project |
| `vite.config.ts`, `tsconfig.json`, `vercel.json`, `src/styles.css` | build |
| `src/components/ui/**` | build |
| `src/server/**`, `src/db/**` | build (runs import protection) |
| `src/routes/**` added, deleted or renamed; `src/routeTree.gen.ts` | build |
| `.github/workflows/**` | workflow validation |
| `scripts/quality.sh`, `scripts/quality/**` | all focused checks |

The checks are:

- **build**: `bun run build` (the production build). After the build, the gate fails if the build changed `src/routeTree.gen.ts`. The Neon Vite plugin does nothing in production mode, so the build does not create or connect to a database.
- **lockfile**: `bun install --frozen-lockfile --dry-run` fails if `bun.lock` does not match `package.json`.
- **SonarJS on the whole project**: `dev` has no SonarJS findings, so a new rule or a plugin upgrade is checked on every file.
- **Biome config validation**: Biome loads `biome.json` and fails on an invalid config. Biome does not run on the whole project, because `dev` still has older Biome findings.
- **workflow validation**: `scripts/quality/check-workflows.ts` parses every workflow and checks that `quality.yml` keeps the merge contract: it runs on `pull_request` with no `paths` or `paths-ignore` filter, and each job in `REQUIRED_JOBS` (`Quality`, `Build`) has its name, has no `if` condition, installs with `bun install --frozen-lockfile` and runs its command.

A change to `doctor.config.json` gets no extra check: React Doctor still has older findings on `dev`, so it cannot run on the whole project yet.

The tests for the selection are in `src/test/quality-changes.test.ts` (temporary git repositories) and `src/test/quality-workflow.test.ts`.

### Policy

Fix the cause of a finding. Do not suppress a rule or change a threshold to pass the gate. If a finding is a false positive, suppress it on that line with a reason, and say so in the pull request.

## Secret scan

The repository is public, so a secret must not reach a commit. `.githooks/pre-commit` runs [gitleaks](https://github.com/gitleaks/gitleaks) on the staged changes and stops the commit when it finds one. CI does not run this scan: after a push, the secret is already public.

Run `npm run hooks:setup` once per clone. It downloads the version in `scripts/hooks/gitleaks-version.sh`, checks its checksum, and keeps it inside the git directory, so all worktrees share it. The scan runs on your computer and sends nothing to a service.

- `.gitleaks.toml` adds two rules to the default ones: a database URL with a password, and the value of a secret variable of this app. When you add a secret variable, add its name there.
- For a false positive, add `gitleaks:allow` and a reason on that line, and say so in the pull request.
- Do not use `git commit --no-verify`.
- If a real secret was pushed, replace it at its provider first. A history rewrite does not make it private again.

## Critical-flow verification

`npm run quality` stays fast and does not start the app. `npm run verify` (`scripts/verify/run.ts`) checks the critical flows against a production build and a real database. CI runs the same command as the **E2E** check (`.github/workflows/e2e.yml`) on `main`, before each production deploy.

The check takes about 10 minutes, so it does not run on a pull request. Run `npm run verify` on your computer for a change to a critical flow, or start the check on the branch: `gh workflow run e2e.yml --ref <branch>`.

When the check fails on `main`, production does not change. Fix it with a new pull request into `dev`, then release again. For a failure that is not related to the code, use **Re-run failed jobs**.

### Run it

```sh
bun install --frozen-lockfile
npx playwright install chromium   # once per machine
npm run verify
```

The command needs PostgreSQL on `127.0.0.1:54329`. `scripts/db` starts the local server if it is not running ([development-database.md](development-database.md)). The command does not need `npm run db:setup`, a `.env` file or a running dev server.

- `npm run verify -- --no-build` reuses the existing `.output/` build.
- Other arguments go to `playwright test`. Example: `npm run verify -- --no-build e2e/trades.spec.ts`.

### What it does

1. It creates a new database `jottrade_test_verify_<random>`, then migrates and seeds it (`scripts/db/cli.ts reset`). The seed data is synthetic.
2. It builds the app (`vite build`, Nitro `node-server` output).
3. It checks the client bundle (see "Client bundle check").
4. It runs the database tests:
   - `src/test/user-isolation.integration.test.ts`: as Bob, the real server handlers cannot read, create, edit, move or delete Alice's trades, accounts, cash flows or strategies, and Alice's rows stay the same. Without a session, reads and writes fail. Account provisioning is checked under concurrent calls.
   - `src/test/all-accounts.integration.test.ts`: every server function that takes several accounts reads only the accounts of the user in that currency, and nothing for a foreign, deleted or empty list. Each total equals the sum of the single accounts.
   - `src/test/saved-symbols.integration.test.ts`: another user cannot see, change or remove a saved symbol. A change or a removal changes no saved trade. The archive holds only the symbols of the user.
   - `src/test/strategy-isolation.integration.test.ts`: the strategy rules. Another user cannot edit, archive, restore or delete a strategy, or put it on a trade with a create, an edit or a bulk edit. An archived strategy stays on its trades and is refused on a new assignment.
   - `src/test/sign-up-provisioning.integration.test.ts`: a sign-up through the real Better Auth instance creates one default account.
   - `src/test/sign-up-mode.integration.test.ts`: each value of `SIGN_UP_MODE`. It makes a second, empty database for `first`, and drops it.
   - `src/test/password-recovery.integration.test.ts`: through the real Better Auth instance, an unknown and a known email get the same reset response; a reset token expires after 1 hour, works one time, and fails when expired; a password change needs the current password; a Google-only user gets no credential change.
5. It starts the production server on a free port and runs the Playwright suite in `e2e/`. This server gets invented Google, Gemini and Resend values. Emails go to a local fake. A second server of the same build has none of them, for `server-setup.spec.ts`. A third one has sign-up closed, for `sign-up-mode.spec.ts`.
6. It always drops the database at the end, also after a failure or `Ctrl+C`.

The run uses a new random `BETTER_AUTH_SECRET` and blank Google, GCP, Gemini and Resend variables until the browser suite. It never reads production credentials.

### The browser suite

| Spec | Flow | Seed user |
| --- | --- | --- |
| `auth.spec.ts` | Redirect to sign-in; sign in and reload; wrong password; another user's trade URL | Alice, Bob |
| `server-setup.spec.ts` | A server with and without Google, Gemini, email and storage: what each page offers, and no value in an answer | Alice (read only), new users |
| `landing.spec.ts` | The scroll plays the rule check until the visitor takes over; a scene plays one time; the habits, the strip and the cards; reduced motion and no scripts; 320px to 1440px; the styles, canonical address and structured data in the first HTML; the styles on the next page; the navigation on an unknown address | None |
| `ai-tools-page.spec.ts` | The page for AI tools with the connection on and off, and without scripts; the choice of an AI tool and the copy of its command; `/llms.txt`, `/robots.txt` and `/sitemap.xml` name this server; the links from the landing page and Settings; 320px to 1440px | Alice (read only) |
| `sign-up-mode.spec.ts` | A server with sign-up closed: the pages, a direct call, a sign-in. An unknown value stops the start | Alice (read only) |
| `accounts.spec.ts` | Switch the account; Trades follows; the choice survives a reload | Alice |
| `all-accounts.spec.ts` | All accounts: the sums, demo and euro accounts, the day of each account, the pages and panels that ask for one account, a delete, 320px | New users, Sam (read only) |
| `server-auth.spec.ts` | A captured server-function read and write fail with no session and with another user's session | Alice, Bob |
| `trades.spec.ts` | Log, edit and delete a trade; each change survives a reload | Erin |
| `broker.spec.ts` | Connect a local Exness API, see the synced trades and the balance check, review a duplicate deposit, disconnect; connect a local Binance API | New users |
| `import.spec.ts` | Import a synthetic Exness CSV, then import it again: no duplicates | Erin |
| `totals.spec.ts` | Home, calendar and strategy totals agree for Bob Main | Bob |
| `home.spec.ts` | "Kept it" and "Undo" are the same on Home and Reviews; the open trades equal the Open group of Trades; today does not follow the filters; the limits of a prop challenge on Home and in Log trade; a failed load with "Try again" at 375px and 1280px | Alice (read only), new users |
| `calendar.spec.ts` | The day, week and month of the calendar open the same totals in Trades; keyboard, weekend columns, 320px and a failed load | Bob (read only), new users |
| `hidden-amounts.spec.ts` | Each signed-in route shows no amount with "Hide amounts" on, at desktop and phone width, also during a reload; the parts that open on a page; the saved limits; one press to show; the landing page does not change | New users |
| `frame.spec.ts` | Old addresses redirect; `N` and focus return; account menu retry; 15 accounts at 320×568 and 768×400 | Alice, Bob, Sam, new users |
| `baseline.spec.ts` | Startup and navigation timings (a record, not a test) | Alice |

Rules for the suite:

- A spec reads only seed data that no spec writes, or rows that it writes itself. Two specs write to Erin with different symbols. The specs run in parallel and in any order. Each run starts from a new database, so no data stays from an earlier run.
- Use role and label selectors. Use a CSS selector only when no role exists (the hidden file input of the import dialog).
- The context uses the `UTC` time zone and the `en-US` locale, so dates and money text are stable.
- Each test sends its own `x-forwarded-for` address. Better Auth limits sign-in per client address in production, and parallel tests must not share one limit.
- Keep the suite small. Add a spec for a critical flow, not for each component.

### Evidence on failure

- `playwright-report/`: the HTML report. Open it with `npx playwright show-report`.
- `test-results/`: a trace, a screenshot and the page structure (`error-context.md`) for each failed test. Open a trace with `npx playwright show-trace <file>`.
- The console output contains the server log lines (`[WebServer]`).

In CI the **E2E** job uploads both folders as the `playwright-evidence` artifact when it fails. The data in them is synthetic, and the auth secret is random for each run.

### Client bundle check

`scripts/verify/check-client-bundle.ts <client dir> <server dir>` fails when a client file:

- names a server-only variable (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_SECRET`, `GCP_SERVICE_ACCOUNT_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `CRON_SECRET`);
- contains the value of one of these variables, as set in the environment of the check;
- contains a marker string from a server-only module (`pg`, `@neondatabase/serverless`, the Better Auth server adapter, the broker key encryption, the Google Cloud Storage client);
- contains a PostgreSQL connection string with credentials.

The check also fails when the server output does not contain a marker, so each marker proves something.

The check also compares the HTML files of the client output with `PRERENDERED_PAGES` (`scripts/verify/client-bundle.ts`). It fails when a listed page is missing, or when another page is there. The CDN gives these files to every visitor, so list only a page with no user data.

The **Build** check builds with the Vercel preset and fake secret values, then runs the check on `.vercel/output/static`. `npm run verify` runs it on `.output/public` with the run's own database URL and secret.

### Performance baseline

`e2e/baseline.spec.ts` records these timings. It runs after the other specs finish, and prints a `Baseline:` line.

| Measure | Meaning |
| --- | --- |
| `signInTtfbMs`, `signInDomContentLoadedMs` | Navigation timing of the first `/sign-in` load (first request to a new server) |
| `signInReadyMs` | From `goto` until the sign-in heading shows |
| `dashboardReadyMs` | From `goto("/home")` until the four key numbers show (before #135: "Across N trades") (Alice, Main USD) |
| `journalReadyMs` | From `goto("/trades")` until the first AAPL row shows |

Conditions: production build, Nitro `node-server`, local PostgreSQL, seeded data, Chromium, one page with no other test running.

| Date | Machine | sign-in TTFB | sign-in ready | dashboard ready | journal ready |
| --- | --- | --- | --- | --- | --- |
| 2026-10-08 | Local, macOS, Apple Silicon (3 runs) | 3–5 ms | 199–276 ms | 158–165 ms | 161–168 ms |
| 2026-10-07 | GitHub Actions `ubuntu-latest`, E2E job (1 run) | 7 ms | 309 ms | 289 ms | 349 ms |

These numbers are a record. They are not budgets. Set a budget only after several CI runs show the normal spread.

### Lighthouse

Measure the landing page on the production build, in a private window. The performance score must be 90 or more.

1. Run `npm run build`.
2. Run `npm run serve -- --port 4173`.
3. Run Lighthouse on `http://localhost:4173/`.

Do not measure `npm run dev`. It sends each source file separately and does not minify it, so the score is always low.

| Date | Server | Mobile score | Largest contentful paint | Size |
| --- | --- | --- | --- | --- |
| 2026-12-30 | Production build (3 runs) | 99–100 | 1.0 s | 0.3 MB |
| 2026-12-30 | `npm run dev` (1 run) | 35 | 6.7 s | 14.8 MB |

## Image check

`.github/workflows/image.yml` runs on amd64 and arm64, on a pull request that changes the image, its setup or the migrations (`paths` in the file). A release from `dev` into `main` does not run it again. It is not in the rulesets. The release workflow runs it before it publishes.

1. It builds the image of the pull request. The build fails when the client bundle check fails, for example without the landing page.
2. `scripts/docker/older-image.sh` gets the last released image. While no release exists, it builds the image of the base commit.
3. `scripts/docker/check.ts` starts servers with the files in `self-host/`. It saves trades on the older image, changes to the new image, and compares the results to the cent. It also checks the other promises of [self-hosting.md](self-hosting.md).

`scripts/docker/journal.ts` logs the trades and reads the results in a browser. The browser runs in the Playwright container, because network changes on the Docker host stop the connections of a browser there. The older image runs with its own copy of this file, so a change of the pages needs a change only in the new copy. Keep its arguments and the names of the results.

To run it on your computer, with Docker:

```sh
docker build -t jottrade:local .
npm run image:check jottrade:local
```

It takes about 2 minutes, because the first broker sync is one minute after the start. Docker must be able to mount the repository and the folder for temporary files (`TMPDIR`).

## Evidence check

`.github/workflows/evidence.yml` runs on each pull request into `dev`, also when its description changes. When the diff changes a component, a page or `src/styles.css`, the description must have one of these:

- a picture with an `https://` address;
- a line `No visual change: <reason>`.

Without one, the check gives a warning and passes. It is not in the rulesets. To make it block, set `EVIDENCE_MODE: block` in the workflow and add `Evidence` to the `dev` ruleset. Do this after some pull requests show that it gives no false warnings.

The check cannot see if a picture shows the right thing. A reviewer does that. The rules are in `scripts/quality/evidence.ts`.

## Server boundaries

Three layers stop the most common server mistakes. Each layer fails with a message that names the file, the line and the fix.

| Check | Runs in | Fails when |
| --- | --- | --- |
| `src/test/server-boundaries.test.ts` (`scripts/quality/server-boundaries.ts`) | `npm run quality` (Vitest), before any build | A `createServerFn` has no `.middleware([authMiddleware])`; a POST has no `.validator()`; a `src/server/` file exports a helper or re-exports a value; a server function imports `requireUserId`; client code (components, hooks, routes, `src/lib/`) directly imports `src/ai/`, `src/broker/`, `src/db/`, `src/lib/auth.ts`, `src/lib/gcp.ts`, `src/lib/server-setup.ts`, `src/lib/server-setup-plugin.ts`, `src/server.ts` or a driver package |
| TanStack Start import protection (`vite.config.ts`) | `bun run build`: the **Build** check, and the focused build check when `src/server/` or `src/db/` changes | Any module in the client graph, also through other files, imports a module in `scripts/quality/server-only.ts` |
| Client bundle check (`scripts/verify/check-client-bundle.ts`) | **Build** and `npm run verify` | The built client files contain a server-only marker, variable name or secret value |

`import type` from a server-only module is allowed, because TypeScript removes it. A client import of a server function from `src/server/` is allowed, because TanStack Start replaces the handler with an RPC call.

`src/routes/api/`, `src/routes/mcp.ts`, `src/routes/[.]well-known.$.ts` and the routes of `/llms.txt`, `/robots.txt` and `/sitemap.xml` are server code: they have only server handlers. The ones outside `/api/` are there because `robots.txt` keeps automatic tools out of it, and because standards fix their addresses.

Narrow exceptions, each with a reason, are in `scripts/quality/server-boundaries.ts`:

- `SERVER_MODULE_EXPORTS`: none.
- `PUBLIC_SERVER_FUNCTIONS`: `getServerSetup` answers yes or no for each optional service, and for sign-up, before a session exists. Every other server function needs a session.
- `NO_INPUT_POSTS`: `exportArchive` and `ensureDefaultAccount` take no input.

### Authenticated server functions

```ts
export const getRows = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(scopeSchema)
	.handler(async ({ data, context }) => readRows(context.userId, data));
```

`authMiddleware` (`src/server/auth-middleware.ts`) runs first. A request without a session fails with "Unauthorized" before the validator and the handler. A handler still checks ownership of each record it reads or writes (`requireOwnedPortfolio` and `userId` conditions).

Tests that call server functions use `src/test/server-fn-mock.ts`. It runs the middleware, the validator and the handler in the same order as the server.

Negative tests:

- `src/test/user-isolation.integration.test.ts` (in `npm run verify`): no session, and another user's session, for reads and writes, on PostgreSQL.
- `e2e/server-auth.spec.ts`: a real server-function read and write, captured in the browser and sent again over HTTP with no session and with another user's session.

### Sign-in rate limit and client address

Better Auth limits sign-in per client address, from `x-forwarded-for` (`src/lib/auth.ts`). Vercel overwrites `x-forwarded-for` with the real client address, so a client cannot choose its rate-limit key in production. A different host must also overwrite the header. The E2E suite sends its own address for each test (`e2e/support.ts`), because it talks to the server with no proxy.

## Branch protection

The repository rulesets `dev` and `main` each protect the branch with that name. A failing or pending **Quality** or **Build** check blocks the merge. "Release" in [workflows.md](workflows.md#release) describes how changes go from `dev` to `main`.

### Rules

The rulesets are the same, but for the merge method and the linear history.

| Rule | Setting | Reason |
| --- | --- | --- |
| Pull request required | 0 approvals | One owner and the agents work alone. GitHub does not let an author approve their own pull request. Raise the number when a second maintainer joins. |
| Status checks | `Quality` and `Build` from GitHub Actions (app id `15368`) | They find most problems in about 3 minutes. |
| Branch up to date | off | When it is on, each merge makes every other pull request run CI again. GitHub still blocks a text conflict. The release pull request checks the combined result, and E2E tests it before a deploy. |
| Merge method | `dev`: squash. `main`: merge commit | A release with a merge commit keeps the commits of `dev`, so the two branches do not drift apart. |
| Linear history | `dev`: on. `main`: off | It blocks merge commits, and a release needs one. |
| Block force pushes (`non_fast_forward`) | on | Protects the history that Vercel deploys. |
| Restrict deletions (`deletion`) | on | Protects both branches. GitHub cannot delete `dev` after a release. |

Each merge to `main` deploys production (`.github/workflows/deploy.yml`). The ruleset keeps unchecked code out of that path.

### Bypass policy

- Only the **Repository admin** role can bypass, and only **For pull requests**. An emergency fix still needs a pull request. A direct push to `dev` or `main` stays blocked.
- Do not add GitHub Apps, bots or other roles to the bypass list.
- Do not use the bypass to merge a pull request with a failing **Quality** check, unless the owner accepts the risk for that pull request.

### Add a required check

`quality.yml` defines the checks **Quality** and **Build**. `REQUIRED_JOBS` in `scripts/quality/workflow.ts` lists them. For a new check, use a stable job name, add it to `REQUIRED_JOBS`, and add the name to `required_status_checks` in both rulesets after the check passes on a pull request. Do not use a `paths` filter on a required workflow: the workflow does not run, and the check stays pending and blocks the merge. Do not use an `if` condition on a required job: GitHub counts a skipped job as a pass, so the merge goes through without the gate. `scripts/quality/check-workflows.ts` enforces this for each job in `REQUIRED_JOBS`.

### Recreate the rulesets

This command makes the `dev` ruleset. For `main`, change `name` and `include` to `main`, change `allowed_merge_methods` to `["merge"]`, and remove `required_linear_history`. Do not use `~DEFAULT_BRANCH`: the protection then moves when the default branch changes.

Run this command with an admin token. Use `PUT repos/pointmekin/jottrade/rulesets/<id>` to change an existing ruleset. The role id `5` is the repository admin role.

```sh
gh api -X POST repos/pointmekin/jottrade/rulesets --input - <<'JSON'
{
  "name": "dev",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [
    { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "pull_request" }
  ],
  "conditions": { "ref_name": { "include": ["refs/heads/dev"], "exclude": [] } },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_linear_history" },
    {
      "type": "pull_request",
      "parameters": {
        "allowed_merge_methods": ["squash"],
        "required_approving_review_count": 0,
        "dismiss_stale_reviews_on_push": false,
        "require_code_owner_review": false,
        "require_last_push_approval": false,
        "required_review_thread_resolution": false
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": false,
        "do_not_enforce_on_create": false,
        "required_status_checks": [
          { "context": "Quality", "integration_id": 15368 },
          { "context": "Build", "integration_id": 15368 }
        ]
      }
    }
  ]
}
JSON
```

### Verify the effective rules

```sh
gh api repos/pointmekin/jottrade/rules/branches/dev
gh api repos/pointmekin/jottrade/rules/branches/main
```

Each output must contain `pull_request`, `required_status_checks` with the contexts `Quality` and `Build`, `non_fast_forward` and `deletion`. The output for `dev` must also contain `required_linear_history`. On a pull request, the merge box must show **Quality** and **Build** as required checks. Do not merge a deliberately failing pull request to test the rule.
