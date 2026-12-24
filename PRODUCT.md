# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary user is an individual trader managing and reviewing their own trading activity. The initial product is primarily for its creator's personal use.

## Product Purpose

JotTrade is a private trading journal for manually recording trades or importing them from supported brokers, then reviewing performance, trading behavior, and strategy effectiveness. It should grow into a feature-complete journal that helps the user understand past decisions and improve future trading.

## Positioning

Use StonkJournal as the product reference: a free, simple trading journal that keeps routine trade capture and review approachable. JotTrade extends that model around the user's own broker workflow, beginning with Exness imports, while retaining simplicity as capabilities expand.

## Operating Context

The user records trades manually or imports broker data, from Exness through its API or its MT4/MT5 CSV export format, or from Binance USDⓈ-M Futures through its API. They review results through a dashboard, performance statistics, a journal, strategies, and a calendar. Keyboard shortcuts should make frequent interactions faster.

## Capabilities and Constraints

Current product capabilities evidenced in the repository include:

- Email/password and Google authentication for private user data.
- Manual trade entry and editing.
- Read-only Exness and Binance USDⓈ-M Futures account sync: trades, open positions, deposits, withdrawals, fees and account figures.
- MT4/MT5 CSV import compatible with the current Exness workflow, including import preview.
- A dashboard with balance, P&L, active-trade, win-rate, profit-factor, equity-curve, risk, and performance analysis.
- A trade journal with filtering and trade details.
- A trading calendar grouped by day.
- Strategy management and strategy-level analysis.
- Multiple portfolios in the data model.
- Light and dark themes.
- A position/setup calculator.

Planned capabilities include:

- Broader, feature-complete dashboard, statistics, calendar, and data-import workflows.
- AI-assisted features.
- TradingView market-data integration.
- Trade planning, position sizing, and P&L calculators.
- Currency conversion.
- TradingView's freely available chart, economic-calendar, and technical-rating integrations, subject to the services and terms available when implemented.

Future features must preserve a simple and intuitive core workflow. Desktop and mobile layouts are both required product surfaces. The product should support efficient keyboard interaction where the platform permits it.

## Brand Commitments

The current product name is JotTrade. The idea in one line: the numbers are ink, your words are pen.

The interface is calm and neutral. Text, buttons and the chosen row are ink on a plain ground. Green and red mark results only. One blue, `pen`, marks what the trader wrote. Each screen has one large figure or one thing to do, and the rest is quiet text of the same size, with the details one press away. Type is one family, Instrument Sans, with IBM Plex Sans Thai for Thai.

[DESIGN.md](DESIGN.md) is the only design source. [docs/design/structure.md](docs/design/structure.md) says which page answers which question.

## Evidence on Hand

- The current application in `src/` demonstrates the authenticated journal, dashboard and statistics, calendar, strategies, settings, and calculator workflows.
- `src/components/journal/ImportZone.tsx` implements the MT4/MT5 CSV mapping used for Exness exports.
- `src/server/importActions.ts` validates and imports mapped trades.
- `src/db/schema.ts` defines private user, portfolio, trade, and strategy records.
- `docs/research/2026-08-06-stonkjournal-feature-inventory.md` is the product-feature reference for StonkJournal. Its evidence labels and uncertainty notes must be preserved when drawing comparisons; it does not prove behavior hidden behind StonkJournal's login.
- `docs/design/screens/` shows the target design of each page, in dark and light.
- No testimonials, customer claims, usage benchmarks, pricing claims, or third-party endorsements have been provided; future work must not fabricate them.

## Product Principles

1. Keep trade capture fast whether the user enters a trade manually or imports broker data.
2. Turn recorded trades into clear, actionable insight about performance, behavior, and strategy.
3. Add capability without making the everyday journal workflow feel complex.
4. Make frequent actions efficient through sensible information architecture and keyboard access.
5. Treat desktop and mobile as complete, coherent experiences.

## Accessibility & Inclusion

Core workflows must work with keyboard input and have clear focus behavior. Interfaces must remain usable and understandable across desktop and mobile screen sizes.
