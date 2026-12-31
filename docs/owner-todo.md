# Owner to-do: production deploys

Production deploys run in GitHub Actions (`.github/workflows/deploy.yml`). The workflow does these steps in this sequence:

1. It runs the E2E check (`.github/workflows/e2e.yml`).
2. It builds the app with `vercel build --prod`.
3. It applies the Drizzle migrations to the production database (`bun run db:migrate`).
4. It deploys the prebuilt output with `vercel deploy --prebuilt --prod`.

If the E2E check or the build fails, the workflow does not migrate. If the migration fails, the workflow does not deploy.

Do the steps below in this sequence. Text in angle brackets, for example `<your-token>`, is a placeholder. Replace it with your value.

## 1. Vercel: get the token and the IDs

- [ ] Open Vercel, go to **Account Settings → Tokens**, and create a token. Name it `jottrade-github-deploy`. Set its scope to the team that owns the project. Copy the token. You cannot see it again. If you set an expiry date, record it: deploys stop when the token expires.
- [ ] Do not use `VERCEL_OIDC_TOKEN` (from `vercel env pull`) as the token. It expires after a short time and cannot authorise CLI deploys.
- [ ] Get the org ID: open the team, go to **Settings → General**, and copy the **Team ID** (`team_...`). For a personal account, use the **User ID** from **Account Settings**.
- [ ] Get the project ID: open the jottrade project, go to **Settings → General**, and copy the **Project ID** (`prj_...`).

## 2. Neon: get the production connection string

- [ ] Open the Neon console. Select the production project and the production branch.
- [ ] Click **Connect**. Turn off **Connection pooling**.
- [ ] Copy the connection string. The host name must not contain `-pooler`. The workflow uses this direct connection for migrations only.
- [ ] Optional, but recommended: before you merge, open the Neon **SQL Editor** and run this query:

  ```sql
  SELECT count(*) FROM drizzle.__drizzle_migrations;
  ```

  The result must be `7`: one row for each migration from `0000` to `0006`. If the table does not exist, or if the count is less than `7`, stop. In this condition, the first deploy tries to create tables that exist and the migration fails. Decide how to align the migration history before you continue.

## 3. GitHub: create the environment and the secrets

- [ ] Go to **Settings → Environments**. Create an environment with the name `production`. If an environment with this name exists (Vercel can create one), use it.
- [ ] In the `production` environment, add these 4 environment secrets:

  | Secret | Value |
  | --- | --- |
  | `VERCEL_TOKEN` | `<token from step 1>` |
  | `VERCEL_ORG_ID` | `<orgId from .vercel/project.json>` |
  | `VERCEL_PROJECT_ID` | `<projectId from .vercel/project.json>` |
  | `PRODUCTION_DATABASE_URL` | `<direct Neon connection string from step 2>` |

- [ ] Optional: under **Deployment protection rules**, add yourself as a **Required reviewer**. Then each production deploy waits for your approval.
- [ ] Optional: under **Deployment branches and tags**, select **Selected branches and tags** and add `main`.

If a secret is missing, the first workflow step fails. The error message gives the names of the missing secrets.

## 4. Merge the deploy pull request and check the first run

- [ ] Merge the deploy pull request only after the 4 secrets exist.
- [ ] Go to **Actions → Deploy**. Open the run for the merge commit.
- [ ] In the step **Migrate production database**, make sure that the log shows that migrations were applied with no error. This run applies migration `0007_absent_killraven`.
- [ ] In the step **Deploy**, make sure that the log shows a production URL.
- [ ] Optional: run the query from step 2 again. The result must be `8`.

To start a deploy manually:

- [ ] Go to **Actions → Deploy → Run workflow**. Select the branch `main`. Click **Run workflow**.

Or, with the GitHub CLI:

```bash
gh workflow run deploy.yml --ref main
```

The workflow deploys only from `main`. A manual run on a different branch does nothing.

## 5. Vercel: check auto-deploy and previews

- [ ] Merge a release into `main`. Make sure that Vercel does not start its own production deployment. Only the GitHub Actions workflow must deploy. `vercel.json` sets `git.deploymentEnabled` to `false` for `main` and `dev`.
- [ ] Open a pull request. Make sure that Vercel still adds a preview deployment to it.

## 6. GitHub: check the `dev` and `main` rulesets

- [ ] Run `gh api repos/pointmekin/jottrade/rules/branches/dev`, and the same command for `main`. Make sure that each output lists the `Quality` and `Build` checks. See [docs/quality-gate.md](quality-gate.md), section "Branch protection".

## 7. App: set the review timezone for each account

- [ ] Sign in to the production app. Go to **Settings → Reviews**.
- [ ] For each trading account, select the account. Set the timezone. If your trading day does not end at midnight, choose its hour. Click **Save review preferences**.

Daily and weekly reviews do not work for an account until it has a review timezone. The server stops with the message "Choose your review timezone first." (see `src/db/reviews.ts`).

## 8. Rollback

To go back to a previous build:

- [ ] Open Vercel, go to the project, and open **Deployments**.
- [ ] Find the last production deployment that worked. Open its menu and select **Instant Rollback** (or **Promote**).
- [ ] Or, with the Vercel CLI: `vercel rollback <deployment-url> --token=<your-token>`.

After an Instant Rollback, Vercel does not move the production domain to new deployments automatically. When the fix is on `main` and deployed, promote that deployment (or undo the rollback) in Vercel.

Migrations have no down step. Roll back the code only. Keep the database schema as it is. Thus, each migration must work with the code that was live before it. If a migration is wrong, write a new migration that corrects it, and deploy it.

## 9. Resend: password reset email

Password reset sends its email through Resend. Without the 2 variables below, production does not send the email, and **Forgot password?** says so. With only one of them, the server log names the missing one.

- [ ] Create a Resend account at <https://resend.com>.
- [ ] In Resend, go to **Domains** and add the domain of the sender address. Add the DNS records that Resend shows. Wait until the domain status is **Verified**.
- [ ] Go to **API Keys** and create a key with **Sending access** for that domain only. Copy the key.
- [ ] In Vercel, open the jottrade project, go to **Settings → Environment Variables**, and add these 2 variables for **Production**:

  | Variable | Value |
  | --- | --- |
  | `RESEND_API_KEY` | `<key from Resend>` |
  | `EMAIL_FROM` | `<sender on the verified domain, for example JotTrade <no-reply@your-domain>>` |

- [ ] Make sure that `BETTER_AUTH_URL` is set to the production URL, for example `https://<your-domain>`. The reset link in the email starts with this URL.
- [ ] Deploy again, so that the new variables apply.
- [ ] Test: open `/sign-in`, click **Forgot password?**, and enter the email of a test account. Make sure that the email arrives and that the link opens the reset page.

Preview deployments do not need these variables. A preview without them runs in production mode, so **Forgot password?** says that the server cannot send email.

## 10. GCP: permission to delete screenshots

Account deletion lists and deletes the objects under `trades/<user id>/` in the screenshot bucket. If the service account cannot do this, each deletion fails with "Your account was not deleted. Try again.", and the server log shows `GCP list failed: 403`.

- [ ] In the Google Cloud console, open **Cloud Storage → Buckets**, select the bucket in `GCP_BUCKET_NAME`, and open **Permissions**.
- [ ] Make sure that the service account in `GCP_SERVICE_ACCOUNT_KEY` has `storage.objects.list` and `storage.objects.delete` on the bucket. The **Storage Object Admin** role has both.
- [ ] Test: sign up a test user, add a trade with a screenshot, and delete the account on `/settings/security`. Make sure that the object is gone from the bucket.
- [ ] Check that object versioning is off on the bucket. With versioning on, a delete keeps the old object versions.
- [ ] Optional: an upload URL from before a delete stays valid for 15 minutes, so an object can appear under a deleted user's prefix. To remove such objects, find them with `gsutil ls gs://<bucket>/trades/` against the user ids that no longer exist, or keep this gap as accepted (it is listed in `docs/feature-map.md`).

## 11. Broker sync

Accounts sync while the app is open. A daily job also removes old deleted trades, and syncs the accounts when nobody opens the app, because Exness deletes history after 30 days and Binance after 3 months. Without the variable below, the job gets a 401 response and does nothing.

- [ ] Make a secret: `openssl rand -hex 32`.
- [ ] In Vercel, add `CRON_SECRET` with this value to the **Production** environment variables. Vercel sends it to the job by itself.
- [ ] Deploy again. Open **Settings → Cron Jobs** and make sure that `/api/cron/broker-sync` shows. Click **Run** and make sure that the log shows status 200.
- [ ] In JotTrade, go to **Settings → Brokers** and connect your account. Use a key with **Trading: Read-only**.
- [ ] Do not change `BETTER_AUTH_SECRET` without a reason. It also encrypts the saved broker keys. After a change, each connection asks for its key again.

Binance refuses requests from some countries, for example the United States, with status 451. The default region of a Vercel function is Washington, D.C. (`iad1`).

- [ ] In Vercel, open **Settings → Functions** and read the function region. If it is in the United States, select a region where Binance is available and which is near the database, then deploy again. The region changes the response time of all pages, because each query goes to the database.
- [ ] Connect a Binance account in production. If the message says "Binance does not accept requests from the region of the JotTrade server", the region is still wrong.

## 12. Other open items

These items are not about deploys. They come from the audit of the merged work for #9, #10 and #11.

- [ ] Close issues #9, #10 and #11. Their pull requests (#35, #37, #36) are merged, and the audit found that they meet their acceptance criteria. #10 meets its undo criterion only partly (see the next item).
- [ ] Create follow-up issues for the bugs that the audit found, or ask Claude to fix them:
  - Import undo marks the restored version's identity as superseded, so the corrected file cannot be imported again (`src/db/import-undo-sql.ts`).
  - A cancelled screenshot upload increases `editRevision`, so undo protects a trade that did not change (`src/server/imageActions.ts`).
  - When a review protects a cash flow, a delete shows "Cash flow not found" instead of a review message (`src/server/cashFlowActions.ts`).
- [ ] Resolve or answer the open Codex review threads on #35, #36 and #37.
- [ ] Optional: collect real, sanitised Exness exports with partial closes to verify imports (#10 release evidence). Issue #17 slice E2 shipped with a synthetic fixture (`e2e/fixtures/exness-partial-close.csv`). It assumes that Exness writes each partial close as its own row with the open time and open price of the original order. Import a real export and check that "Review groups" suggests the partial closes. If it does not, tell Claude which columns differ.

## 13. Image for self-hosting: the first release

`.github/workflows/release.yml` publishes `ghcr.io/pointmekin/jottrade` for amd64 and arm64. It runs only when you push a version tag. It uses the token of GitHub Actions, so it needs no secret and no registry account.

- [ ] Choose the version, for example `1.0.0`. On an up-to-date `main`, run `git tag v1.0.0`, then `git push origin v1.0.0`.
- [ ] Go to **Actions → Release**. Make sure that the image checks and **Publish the image** pass.
- [ ] Open your GitHub profile, then **Packages → jottrade → Package settings**. Set the visibility to **Public**. A new package is private, and then nobody else can get the image.
- [ ] In the same settings, make sure that the repository `pointmekin/jottrade` has access to the package.
- [ ] Make sure that `docker logout ghcr.io` and then `docker pull ghcr.io/pointmekin/jottrade:1.0.0` work.
- [ ] Create a GitHub release for the tag. Write in the notes if the version before it does not work with the new tables. The guide sends people to these notes.

## 14. Dev database: automatic migrations

`.github/workflows/migrate-dev.yml` applies new migrations to the Neon `dev` database after they merge into `dev`. All Vercel previews use this database. If the secret is missing, the first workflow step fails.

- [x] In GitHub, go to **Settings → Environments** and create the environment `dev-database`. Under **Deployment branches and tags**, allow only the branch `dev`.
- [x] In this environment, add the secret `DEV_DATABASE_URL` with the connection string of the Neon `dev` branch. Do not use the production URL.
- [ ] After the workflow merges, start it: `gh workflow run migrate-dev.yml --ref dev`. Make sure that the run passes.

If you change the password of the Neon `dev` branch, update this secret and the Vercel **Preview** variable `DATABASE_URL`. To repair the database, see [Dev database](development-database.md#dev-database).

## 15. AI tools: turn on the connection

An AI tool can read the journal after the trader agrees. This is off until you turn it on. Do these steps after the release that has the feature.

- [ ] In Vercel, open the jottrade project, go to **Settings → Environment Variables**, and add `AI_CONNECTIONS` with the value `on` for **Production** only. A preview has another address than `BETTER_AUTH_URL`, so a connection does not work there.
- [ ] Make sure that `BETTER_AUTH_URL` is the production URL and starts with `https://`. With another address, the feature stays off, and the server log says why.
- [ ] Deploy again, so that the new variable applies.
- [ ] Test: open **Settings → Your data**. Make sure that **AI tools** shows an address that ends with `/mcp`. Connect one AI tool, ask a question, and select **End**. See [ai-tools.md](ai-tools.md).

To turn it off, remove the variable and deploy again. Then no connection works.
