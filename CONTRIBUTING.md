# Contribute to JotTrade

This guide takes you from a clone to a pull request. To report a security problem, read [SECURITY.md](SECURITY.md) first. Do not open a public issue for it.

## Before you start

You need macOS or Linux (on Windows, use WSL), Git, and:

- [Bun](https://bun.sh), at the version in `.bun-version`.
- [Node.js](https://nodejs.org), at the major version in `.nvmrc`.
- To run the app: PostgreSQL 16 or later on your computer, or Docker. The quality gate does not need a database.

Find or open an [issue](https://github.com/pointmekin/jottrade/issues) that says what you want to change. For a new feature, wait for an answer in the issue before you write the code.

## Set up

1. Fork the repository on GitHub, then clone your fork:

   ```sh
   git clone https://github.com/<your-account>/jottrade.git
   cd jottrade
   git remote add upstream https://github.com/pointmekin/jottrade.git
   git fetch upstream
   ```

2. Install the packages and turn on the secret scan:

   ```sh
   bun install --frozen-lockfile
   npm run hooks:setup
   ```

3. Make a branch from the latest `dev`:

   ```sh
   git switch --no-track -c <your-branch> upstream/dev
   ```

4. Check that the quality gate passes before you change anything:

   ```sh
   BASE=upstream/dev npm run quality
   ```

## Run the app

```sh
npm run db:setup   # local database with synthetic data, and the values in .env
npm run dev        # http://localhost:3000
```

If PostgreSQL is not installed, use Docker: `JOTTRADE_PG_MODE=docker npm run db:setup`.

[docs/development-database.md](docs/development-database.md) lists the test users and their password. It also describes the other database commands. Never use a production database or real trading data.

## Make the change

- Make one pull request for each issue. Change only what the issue asks.
- Read [AGENTS.md](AGENTS.md). It describes the architecture, the conventions and the code style, for people and for coding agents.
- Find the feature in [docs/feature-map.md](docs/feature-map.md). Update that file when you add or change a feature.
- For a change that people see, read [DESIGN.md](DESIGN.md). It is the only design source. [docs/design/structure.md](docs/design/structure.md) says where a new feature goes.
- Add or change a test for each behavior that you change.
- For a database change, follow "Migration and rollout" in [docs/workflows.md](docs/workflows.md#migration-and-rollout). In your fork, run `git fetch upstream` first, and use `upstream/dev` where that page says `origin/dev`.

## Check the change

Run the quality gate before each commit. It must pass:

```sh
BASE=upstream/dev npm run quality
```

`BASE` is the branch that your change is compared with. A file that you touch must have no findings when you finish, also when the finding is older than your change. Fix the cause. Do not suppress a rule. [docs/quality-gate.md](docs/quality-gate.md) describes each check.

If your change touches sign-in, accounts, trades, import or totals, also run the browser tests. They need PostgreSQL:

```sh
npx playwright install chromium   # one time; on Linux and WSL, add --with-deps
npm run verify
```

If your database server runs in Docker, start it first with `JOTTRADE_PG_MODE=docker npm run db:server -- start`.

## Open the pull request

1. Write each commit message as a [Conventional Commit](https://www.conventionalcommits.org), for example `fix(calendar): show the week total`.
2. Push your branch to your fork, and open a pull request to `dev` of `pointmekin/jottrade`. The owner releases `dev` into `main`.
3. Fill in the template, and accept the [contributor agreement](CLA.md) there. Put `Closes #<issue>` in the text, and show each command that you ran with its result.
4. For a change that people see, add screenshots in light and dark, and at phone width. Use only the synthetic data.

The repository is public. Do not put a secret, personal data or a real trading account in a commit, a screenshot or a comment.

The same quality gate runs on the pull request. A maintainer can need to approve the first run for a new contributor.

## Licence of a contribution

You keep the copyright of your work. You license it to everyone under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). You also give the project owner the right to use, change and license it under other terms, including in a version that is not open source.

[CLA.md](CLA.md) is the full agreement. Read it before you open a pull request, and accept it with the line in the pull request template. A pull request from another person is merged only with this statement.
