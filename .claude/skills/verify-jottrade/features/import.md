# Import

A trader adds trades from a broker statement or a CSV file, and checks them before they are saved.

## Sub-features

- `import-start`: the first step, for a statement PDF.
- `import-preview`: the trades of a CSV file, before they are saved.

## How to get to it (user POV)

- Press "Import" on Trades.
- For a CSV file, then press "Other ways to import".

## Driving it with npm run proof

Preconditions: none. The file is `e2e/fixtures/exness-trades.csv`, with invented trades.

- **All states.** Run `npm run proof -- shoot .claude/skills/verify-jottrade/features/import.json`. It exits 0, and the preview shows `EURUSD`. It saves nothing.

## Gotchas

- The file field is hidden, so the recipe uses `css` for it. Check "I confirm" first.
- Never use a real statement. The pictures are public.
