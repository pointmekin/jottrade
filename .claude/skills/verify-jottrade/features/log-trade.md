# Log trade

A drawer that saves a new trade from any page.

## Sub-features

- `log-trade-form`: the open drawer.
- `log-trade-saved`: the new trade in the list.

## How to get to it (user POV)

- Press "Log trade" in the bar of a page.
- Press `N` outside a field.

## Driving it with npm run proof

Preconditions: Erin has no trade with the symbol `PROOF`. `npm run proof -- up --reset` removes it.

- **All states.** Run `npm run proof -- shoot .claude/skills/verify-jottrade/features/log-trade.json`. It exits 0, and the table "Trades" shows a row `PROOF`.
- **The saved row.** Run `npm run proof -- db "select symbol, status, entry_price, quantity from trades where user_id = 'seed-erin'"`. It gives `PROOF`, `OPEN`, `100`, `2`.

## Gotchas

- The drawer and its button have the same name. Use `within` for the button that saves.
- The button says "Log anyway" when a trading rule warns.
- A second run without a reset adds a second trade.
