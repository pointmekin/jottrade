# JotTrade verification map

Each feature has a guide and a recipe that `npm run proof -- shoot` and `compare` can run. [docs/feature-map.md](../../../../docs/feature-map.md) lists every route and entry point of the app.

## Conventions

- Start from `npm run proof -- up --reset`.
- The seed trades are from 2024 to March 2026, and the app opens with the last 90 days. Add `?period=all` to see them.
- The recipes run side by side. A shot that saves data uses a user that no other shot of the same file uses, with one size and one theme.
- When a name in a recipe is out of date, correct the recipe in the same pull request.

## Features

| Guide | Recipe | What it shows |
| --- | --- | --- |
| [home.md](home.md) | `home.json` | Today, the open trades and the result |
| [trades.md](trades.md) | `trades.json` | The list, the trade next to it, the empty state |
| [log-trade.md](log-trade.md) | `log-trade.json` | The form, and a trade that is saved |
| [reviews.md](reviews.md) | `reviews.json` | A review of a day, and Catch up |
| [import.md](import.md) | `import.json` | The first step, and the preview of a CSV file |
