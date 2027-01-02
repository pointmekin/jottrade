---
name: verify-jottrade
description: Run this checkout's own JotTrade (local trading journal web app), sign in as a seed user, drive a screen in a real browser, and take the before and after screenshots of a pull request. Use when a change touches rendered UI, to prove that a change works in the running app, or when asked to run, check or screenshot JotTrade. Not for Vitest or the Playwright suite (`npm run verify`).
---

# Verify JotTrade

A change to the UI is proven when a person can see it: the same screen, user, data and size, before and after. `npm run proof` does the repeatable parts. You choose what to show, look at the pictures, and judge them.

Run every command from the root of the checkout. `npm run proof` alone prints the usage.

## The usual run

1. Write a shots file for the screens that you changed. Keep it outside the repository, for example in your scratch folder. Start from the nearest recipe in [features/](features/README.md).
2. Put every screen in that one file. After the last UI change, commit, then run `npm run proof -- compare <shots.json>` once. It builds the base commit and your checkout, resets both databases, and takes each picture on both. It takes about 1 minute. Run it in the background: each build waits while another checkout runs a heavy check.
3. Read the result of each picture:
   - `changed`: with the share of the pixels and the place. Is it the place that you changed?
   - `same`: this picture does not show your change. Fix the shot, or remove it.
   - `new`: the shot has `isNew`, so it has no "before".
   - `FAIL`: a step failed, a request gave a 5xx, the page threw an error, asked for a sign-in, or scrolls sideways. The picture becomes `*.failed.png`.
4. Look at the `*.preview.png` files.
5. Publish the full-size files that show the change, and paste the printed table into Evidence:

   ```sh
   ~/.claude/skills/full-send/scripts/publish-evidence <folder>/before-<id>.png <folder>/after-<id>.png
   ```

   The repository is public. Publish only pictures of this instance, because its data is invented.
6. Run `npm run proof -- down --all`. The evidence stays.

## Launch

`npm run proof -- up` starts the production build with its own port, database and local broker APIs, and signs in the seed users. It builds only when the source changed. It is ready when it prints the address. `--reset` restores the seed data.

- Needs `bun install --frozen-lockfile`, and one time for each computer `npx playwright install chromium`.
- The port and the database come from the path of the checkout, so worktrees run side by side. When a port is taken, set `JOTTRADE_PROOF_PORT`. Do not stop a process that you did not start.
- It never reads the database or the keys in `.env`. A checkout can hold a copy that names a remote database, so do not use `npm run dev` for a proof.
- Do not run `npm run verify` in the same checkout at the same time. Both write `.output/`.

## Doctor

`npm run proof -- doctor` only reads. Run it first when something looks wrong. Each `FAIL` line names its fix.

## Drive

`npm run proof -- shoot <shots.json>` takes only the "after" pictures. Use it while you work. After an edit, run `up` first.

```json
{
  "name": "my-change",
  "scenarios": ["broker"],
  "shots": [
    {
      "name": "trade-panel",
      "path": "/trades?period=all",
      "user": "alice",
      "viewports": ["desktop", "phone"],
      "themes": ["dark", "light"],
      "steps": [
        { "click": { "role": "button", "name": "Log trade" } },
        { "see": { "role": "dialog", "name": "Log trade" } }
      ]
    }
  ]
}
```

- **Users:** `alice` (3 accounts, 45 trades), `bob` (2 accounts, 4 trades), `erin` (no trades), `nora` (no account), `sam` (55 trades), or `null` for a visitor.
- **Defaults:** one dark desktop picture, 1440x900. Add `phone` (390x844) when the layout changed, and `light` when a colour changed.
- **Steps:** `click`, `hover`, `fill` with `value`, `choose` with `option`, `upload` with `file`, `press`, `see`, `gone`.
- **Targets:** exactly one of `role` (with `name`), `label`, `text` or `css`. Add `exact`, or `within` with another target. The app has no test ids. `e2e/support.ts` and the specs show names that work.
- **A step that failed** prints the roles and names on the page. Take the next target from there.
- **The base had another control:** put its steps in `baseSteps`.
- **A state that the seed data does not have:** use a scenario. `npm run proof` lists them. Add one to `scripts/agent/scenarios.ts` when a second task can use it.

## Evidence

- Drive the path of a real user. Do not write to the database to make the result that you want to prove.
- For a change that saves something, also show the row: `npm run proof -- db "select ..."`. It refuses to write.
- Show the action and its result, not only the last screen.
- Files are in `~/.cache/jottrade-verify/<checkout>/evidence/<name>/`. `npm run proof -- env` prints the path. `compare` empties the folder of its list first.

These cannot run here: Google sign-in, screenshot upload, Gemini and email. Their keys are blank. Exness and Binance are local copies.

## Cleanup

`npm run proof -- down` stops the app of this checkout. `--all` also drops both databases and removes the base checkout. Both keep the evidence.
