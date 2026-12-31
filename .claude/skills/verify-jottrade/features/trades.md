# Trades

Trades lists the trades by day. A wide window shows the chosen trade next to the list.

## Sub-features

- `trades-list`: the list with its filters and total.
- `trades-panel`: one trade next to the list.
- `trades-empty`: the page of a user with no trades.

## How to get to it (user POV)

- Press "Trades" in the sidebar, or in the tab bar on a phone.
- Follow a link from Home, Calendar or Insights. It opens the list with filters.

## Driving it with npm run proof

Preconditions: none.

- **All states.** Run `npm run proof -- shoot .claude/skills/verify-jottrade/features/trades.json`. It exits 0. A press on the first trade of Bob shows the region "Trade".

## Gotchas

- Below 1024 px, a press on a trade opens its page. There is no region next to the list.
- Sam has 55 trades, which is more than one page.
