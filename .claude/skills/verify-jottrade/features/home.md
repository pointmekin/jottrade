# Home

Home answers "can I still trade, and how is it going": today, the open trades, and the result of the chosen days.

## Sub-features

- `home-all-time`: the result, the open trades and the period strip with data.
- `home-open-trade-today`: a trade that opened today.
- `home-no-trades`: the first steps of a new user.

## How to get to it (user POV)

- Sign in. Home is the first page.
- Press "Home" in the sidebar, or in the tab bar on a phone.

## Driving it with npm run proof

Preconditions: none. The recipe adds the `open-today` scenario.

- **All states.** Run `npm run proof -- shoot .claude/skills/verify-jottrade/features/home.json`. It exits 0. The region "Result" shows for Alice.

## Gotchas

- Without `period=all`, Alice has no trades on Home.
- No seed user has a trade of today. Use the scenario `open-today`.
- A new user sees the setup guide above "Today".
