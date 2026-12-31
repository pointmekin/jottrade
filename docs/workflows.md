# Workflows

These workflows apply to all contributors and all agents. They use only the repository commands. [quality-gate.md](quality-gate.md) describes the checks, and [development-database.md](development-database.md) describes the local databases.

## Bounded implementation

Inputs:

- One issue with acceptance criteria.
- The base branch, usually `origin/dev`.

Scope:

- Change only the files that the acceptance criteria need.
- Do not refactor or format unrelated code.
- Write each open question in the pull request. Do not guess a product decision.

Steps:

1. Read `AGENTS.md` and the issue.
2. Find the feature in [feature-map.md](feature-map.md). Read its entry points and its verification column.
3. Reuse the existing types, `as const` objects, query keys and server functions.
4. Write or change a test in `src/test/` for each acceptance criterion that a unit test can show.
5. Make the change.
6. Update `docs/feature-map.md` when the change adds or changes a feature.
7. Run `npm run quality`.
8. Run `npm run verify` when the change touches a critical flow.
9. When the change touches rendered UI, take the before and after pictures with `npm run proof -- compare`. See [verify-jottrade](../.claude/skills/verify-jottrade/SKILL.md).
10. Open a pull request into `dev` with `.github/pull_request_template.md`.

Verification:

- `npm run quality` exits 0.
- `npm run verify` passes for a critical-flow change.
- The pull request shows each command and its result, and the pictures of a UI change.

Stop when:

- All acceptance criteria have evidence. Stop and do not add more features.
- The issue is not clear, or the change must touch code out of scope. Stop and ask the owner.

## Proportional debugging and verification

Inputs:

- A failure: a test, a gate finding, a CI log or a bug report with steps.

Scope:

- Make the investigation proportional to the risk. A local cause with a clear stack trace needs a fast fix. An intermittent failure or a critical-flow failure needs a reproduction first.
- Fix the cause. Do not suppress a rule, change a threshold or delete a test to pass.

Steps:

1. Reproduce the failure with the smallest command, for example `npx vitest run <file>`.
2. For a database or browser failure, use a disposable `jottrade_test_*` database. See [Several worktrees and verification runs](development-database.md#several-worktrees-and-verification-runs).
3. For an `npm run verify` failure, read the evidence. See [Evidence on failure](quality-gate.md#evidence-on-failure).
4. Write a test that fails for the cause, when a test can show it.
5. Fix the cause. Run the test again.
6. Run `npm run quality`, then `npm run verify` when the failure was in a critical flow.

Verification:

- The new or changed test fails before the fix and passes after it.
- The gate commands exit 0.

Stop when:

- The failure no longer occurs and the gate passes.
- You cannot reproduce the failure. Record the steps and the results in the issue, and stop.
- The same class of failure occurred before. Go to [Correction to guardrail](#correction-to-guardrail).

## Migration and rollout

Inputs:

- A schema change in `src/db/`.

Scope:

- Make only expand changes: add a table, a nullable column or a column with a default.
- The live code must work with the new schema. `.github/workflows/deploy.yml` migrates production before it deploys the new code.
- Migrations have no down step. A drop or a rename needs a later release, after no live code uses the old name. A later pull request in the same release is not enough.
- Do not edit a migration that is on `dev`.

Steps:

1. Change the schema in `src/db/`.
2. Run `npx drizzle-kit generate --name <name>`. Read the generated SQL.
3. Apply it to your worktree database with `npm run db:dev:migrate`.
4. Apply it from an empty database: `DATABASE_URL=postgresql://jottrade:jottrade@127.0.0.1:54329/jottrade_test_<name> npm run db:reset`.
5. Run `npm run quality` and `npm run verify`.
6. Remove the disposable database with `npm run db:drop` and the same `DATABASE_URL`.
7. In the pull request, write the rollout impact: the new objects, and why the live code still works.

When `dev` adds a migration with the same index as your branch:

1. Take `dev`'s `drizzle/meta`: `git checkout origin/dev -- drizzle/meta`.
2. Delete the branch migration `drizzle/<index>_<tag>.sql`.
3. Run `npx drizzle-kit generate --name <name>`. It writes the next index.
4. On a new disposable `jottrade_test_*` database, apply `dev`'s migrations first, then the branch migration. For example, run `npm run db:reset` on a checkout of `origin/dev`, then `npm run db:dev:migrate` with the same `DATABASE_URL` on the branch.
5. Run `npm run quality`. `src/test/migration-journal.test.ts` checks the journal, the SQL files and the snapshot chain.

Verification:

- `npm run quality` exits 0, with the migration journal test.
- `npm run db:reset` applies all migrations to an empty `jottrade_test_*` database.
- `npm run verify` passes.

Stop when:

- The migration applies after `dev`'s migrations and the gate passes.
- The change needs a destructive step. Split it into a later pull request and ask the owner.

After the merge into `dev`, `.github/workflows/migrate-dev.yml` applies the migration to the shared Neon `dev` database. All Vercel previews use this database. Make sure that the **Migrate dev database** run passes. If it fails, see [Dev database](development-database.md#dev-database).

Accepted limit: the preview of a pull request with a new migration can fail until that pull request merges. Use `npm run verify` and your worktree database to check the change before the merge.

Production migrations: see [Production migrations](development-database.md#production-migrations).

## Release

Feature pull requests go into `dev` with a squash merge. A release merges `dev` into `main` and deploys production.

| Event | What runs |
| --- | --- |
| Pull request into `dev` | **Quality**, **Build**, a Vercel preview, and **Image** when its paths change |
| Push to `dev` | The migration of the shared `dev` database, only when `drizzle/**` changes |
| Pull request from `dev` into `main` | **Quality** and **Build**, on the combined changes |
| Push to `main` | **E2E**, then the production deploy |

Steps:

1. Open the pull request only when you are ready to release, because each push to `dev` runs its checks again:

   ```sh
   gh pr create --base main --head dev --title "chore: release <date>" --body "<the changes and the migrations>"
   ```

2. When the checks pass, merge it with a merge commit: `gh pr merge <number> --merge`. Do not use squash or rebase. They make new commits that `dev` does not have, and then the next release shows old changes and conflicts.
3. Look at the **Deploy** run. When E2E fails, production does not change. Fix it with a pull request into `dev`, then release again.

Do not merge `main` back into `dev` after a release. `main` has only an extra merge commit, with the same files.

An urgent fix takes the same path. When `dev` has work that cannot go to production:

1. Make a branch from `origin/main`. Open its pull request into `main`, and merge it with a merge commit.
2. Cherry-pick the fix onto a branch from `origin/dev`. Open a pull request into `dev` immediately, so that the next release keeps the fix.

## Correction to guardrail

When a review or an integration finds a mistake that can occur again:

1. Record the failure class in one sentence.
2. Choose the strongest practical remedy, in this order:
   1. A data model or a module boundary that makes the mistake impossible.
   2. An automated check in `npm run quality` or `npm run verify`.
   3. A step in a workflow in this file.
   4. A sentence in `AGENTS.md` or in a doc.
3. Add the correction to the list below.

Do not write a record for a small, one-time correction.

Recorded corrections:

| Date | Failure class | Remedy |
| --- | --- | --- |
| 2026-12-31 | Agents looked at a UI change and wrote "I looked at it", but the pull request had no pictures: 19 of 20 UI pull requests from #251 on. | Script: `npm run proof -- compare` takes the same pictures on the base commit and on the branch. The step is in [Bounded implementation](#bounded-implementation). |
| 2026-11-07 | Import verification passed on empty accounts while legacy grouped trades blocked an unchanged reimport. | Unit and database checks cover legacy adoption after grouping, including unchanged positions, fills and account totals; changed grouped executions remain protected. |
| 2026-10-08 | PRs #48 and #49 both added migration index `0008` to `drizzle/meta/_journal.json`. Only a manual integration found it. | Automated check: `src/test/migration-journal.test.ts` (`scripts/quality/migrations.ts`) fails when journal indexes are not unique and contiguous from 0, when a journal tag and a `drizzle/*.sql` file do not match, or when the snapshot `prevId` chain breaks. The renumber steps are in [Migration and rollout](#migration-and-rollout). |

## Maintenance

Owner: the repository owner (@pointmekin) owns the checks, the test fixtures and these docs.

Review cadence: at each release, or monthly when there is no release, read this file and the recorded corrections. Remove a step that no longer helps.

Trust indicators. Collect each from GitHub. There are no targets or scores.

- Repeated review corrections: the same correction in the review comments of two or more pull requests.

  ```sh
  gh pr list --state merged --limit 50 --json number,title,reviews
  ```

- Escaped regressions: `fix:` commits and reverts on `dev` for a recent change.

  ```sh
  git log origin/dev --oneline -i -E --grep '^(fix|revert)'
  ```

- Verification success rate: the share of successful runs of `quality.yml`. Each run has the `Quality` and `Build` jobs. `deploy.yml` runs `E2E` on `main`.

  ```sh
  gh run list --workflow quality.yml --limit 100 --json conclusion
  ```

Event-triggered agent automation is deferred. Do not start an agent from an issue, an alert or a schedule until these prerequisites are true:

- `npm run verify` passes reliably in CI.
- The `dev` and `main` rulesets enforce the required checks.
- The trust indicators above have a baseline from at least one review cycle.

After that, the first step is one pilot that opens a draft pull request from one issue or alert. No automation deploys or merges.
