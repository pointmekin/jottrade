# Check of the overhaul (issue #147)

This is the state of 2026-12-25, before the merge of issue #147. [feature-map.md](../feature-map.md) describes the features.

## How it was checked

- **Browser suite**: `npm run verify` on the production build. The specs in `e2e/` are named without `.spec.ts`.
- **Accessibility**: axe-core 4.10 with the WCAG 2.2 A and AA rules and the best practices, at 1440px and 390px, in both themes, and the accessibility tree of each page (names, roles, landmarks, headings).
- **Keyboard**: Tab through each page to its end. Each stop is in view and has a visible focus ring, and no page holds the focus.
- **Reduced motion**: no animation or transition runs, except the loading spinner.
- **Width**: no sideways scroll at 320, 375, 390, 768 and 1440px. 1024px was checked too.

## Routes

"Yes" means that the page passes in both themes.

| Route | States in the feature map | Works | Browser suite | Accessibility, keyboard, motion | Width |
|---|---|---|---|---|---|
| `/` | landing | Yes | accessibility and width check | Yes | Yes |
| `/sign-in` | sign-in, wrong password, Google busy, `next` | Yes | `auth`, `baseline` | Yes | Yes |
| `/sign-up` | form and errors | Yes | unit `auth-pages` | Yes | Yes |
| `/forgot-password` | form, sent | Yes | `password` | Yes | Yes |
| `/reset-password` | form, error, done, bad link | Yes | `password` | Yes | Yes |
| `/two-factor` | code, recovery code | Yes | `two-factor` | Yes | Yes |
| `/home` | checklist, today, focus, result, open, worth a look, latest | Yes | `home`, `onboarding`, `scope` | Yes | Yes |
| `/trades` | list, side panel, filters, columns, bulk edit, import and export | Yes | `trades-list`, `trade-panel`, `sort`, `import` | Yes | Yes |
| `/trades/$tradeId` | open, closed, pending, missing trade | Yes | `trades`, `positions` | Yes | Yes |
| `/calendar` | month, day panel | Yes | `calendar` | Yes | Yes |
| `/insights/performance` | breakdown and more figures | Yes | `drilldown`, `totals` | Yes | Yes |
| `/insights/habits` | skip, results by mistake | Yes | `drilldown` | Yes | Yes |
| `/insights/rules` | days, rules, breaks | Yes | `rules-dashboard` | Yes | Yes |
| `/insights/strategies` | list, view, form | Yes | `playbook` | Yes | Yes |
| `/reviews` | days, weeks, editor, numbers, conflict | Yes | `reviews` | Yes | Yes |
| `/settings` | list on a phone, first page on a desktop | Yes | `settings` | Yes | Yes |
| `/settings/accounts` | accounts, entries | Yes | `accounts`, `settings` | Yes | Yes |
| `/settings/brokers` | connect, sync, review | Yes | `broker` | Yes | Yes |
| `/settings/rules` | rules form | Yes | `risk-rules` | Yes | Yes |
| `/settings/tags` | tags and mistakes | Yes | `settings` | Yes | Yes |
| `/settings/reviews` | timezone, end of the trading day, week start | Yes | `settings` | Yes | Yes |
| `/settings/appearance` | theme | Yes | `settings` | Yes | Yes |
| `/settings/data` | export, import history | Yes | `settings` | Yes | Yes |
| `/settings/security` | password, two-factor, sessions, delete account | Yes | `password`, `two-factor`, `sessions`, `account-deletion` | Yes | Yes |
| an unknown address | not found page | Yes | accessibility and width check | Yes | Yes |

## Old addresses

| Address | Opens | Works |
|---|---|---|
| `/dashboard` | `/home` | Yes |
| `/journal`, `/journal/$tradeId` | `/trades`, `/trades/$tradeId` | Yes |
| `/journal?view=funding`, `/journal?view=adjustments` | The entries in `/settings/accounts` | Yes |
| `/strategies` | `/insights/strategies` | Yes |
| `/insights` | `/insights/performance` | Yes |
| `/profile` | `/settings/security` | Yes |
| `/settings#rules` and the other names | That page of Settings | Yes |
| `/exness-adjustments-export.js` | The export script that the import dialog names | Yes |

## Entry points

| Entry point | Works |
|---|---|
| Sidebar, and the tab bar on a phone | Yes |
| Account menu: change the account, New account, Settings, Profile, Sign out | Yes |
| Log trade: the button, `N`, `/trades?intent=log`, "Log your first trade" (also when Trades is open) | Yes |
| Find or ask: `Cmd/Ctrl+K`, the sidebar, the search button on a phone | Yes |
| Command, Gemini fallback and dictation in Find or ask | Yes |
| Period strip, filters, saved views and "Columns and order" | Yes |
| Import CSV, import history and undo | Yes |
| Export these trades, and the full archive | Yes |
| Trade page: note, mistakes, tags, playbook, rules, facts, fills, original plan, similar trades, screenshots, arrows | Yes |
| Setup checklist, also from Settings | Yes |
| Broker connections: connect, sync, review, disconnect | Yes |
| Installed app: manifest, icons and start page | Yes |
| Password reset email and its link | Yes |
| `/api/auth/*` and `/api/cron/broker-sync` | Yes |

Gemini and dictation have unit tests only, because they need a key and a microphone. The Google sign-in and an upload of a screenshot to the real bucket need real accounts, so they have unit and database tests only.

## Removed

No route and no feature is removed. These parts of the old design are gone, because nothing used them:

| Part | Proof |
|---|---|
| `ui/calendar.tsx`, `ui/slider.tsx`, `ui/card.tsx` | No import in the app, the tests or the scripts |
| `react-day-picker`, `@radix-ui/react-slider`, `web-vitals` | Only those files, or nothing, imported them |
| The side panel and the parts of the old sign-in pages | The new frame replaces them |
| `.toolbar`, `.page-section`, the chart colours 1 to 3 and four colour tokens | No use in `src/` |
| `promo/stills/` | Frames of the old video that nothing links |
| The product video in the README | It shows the old design. Pictures replace it |

## Kept

- `promo/` still holds the old product video and its source. Nothing links to them. The owner decides if a new video replaces it.
- `getRuleToday`, which a page that was open before the release of the new Home still calls.

## Known exceptions

- While a menu is open, axe reports the page behind it (hidden, with links in it) and the missing `main`. The menu holds the focus, so nobody reaches that content.
- The account menu and the list of Find or ask hold a status line for screen readers. The ARIA rules allow only items there. Screen readers read it.
- On Home, Tab stops once at the end of the page on an empty focus guard of the dialog library. One more press goes on.
- There is no "Skip to content" link. The landmarks and headings give the same way past the sidebar.
