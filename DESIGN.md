# JotTrade design system

This file is the only design source for JotTrade. Read it before you change a screen.

- [docs/design/structure.md](docs/design/structure.md): the pages, and where each thing goes.
- [docs/design/screens/](docs/design/screens/README.md): a picture of each page, in dark and light.
- `src/styles.css`: the colour and type values. The names below map to its variables.

When a screen and an issue disagree, the issue is right.

| Name here | Variable in `src/styles.css` |
| --- | --- |
| `ground` | `--background` |
| `side` | `--side` |
| `raised` | `--secondary`, `--muted`, `--accent` |
| `hover`, `pressed`, `edge` | the same names |
| `line` | `--border` |
| `control` | `--input` |
| `ink` | `--foreground`, `--primary` |
| `ink-soft` | `--muted-foreground` |
| `ink-faint` | `--faint` |
| `pen` | `--pen`, `--ring` |
| `gain`, `loss`, `warn` | `--success`, `--destructive`, `--warning` |

## The idea

The numbers are ink. Your words are pen.

A broker already shows the numbers. A journal is worth opening because it also holds what the trader thought, and puts the two side by side. So the interface is neutral, money is green or red, and one blue is kept for things the trader wrote. If a screen has no blue on it, the trader has not written anything there yet.

## Two things only JotTrade has

- **The period strip.** One grey bar for every trading day sits under the page bar. Drag across it and the whole app is about those days. There is no other date filter anywhere.
- **The rule check.** Logging a trade shows what it does to the trader's own rules, in numbers, before they commit. It never blocks. It asks why.

Protect both. A change that weakens either needs a very good reason.

## Rules that decide most questions

1. **One thing speaks, the rest waits.** Every screen has one large figure or one thing to do. Everything else is quiet text of the same size.
2. **Quiet by default, complete on request.** A part with nothing in it is hidden, unless the trader can fill it. An explanation is in the detail of its figure, not on the page. Show what a trader needs at a glance. The rest is one press or one hover away, in the same place, never on another page and never gone. The control that opens it names what is inside: "Fills, similar trades and screenshots", not "More".
3. **Colour a result once.** `gain` and `loss` go on the dollar result of a single trade, on today, and on the bars of a breakdown. R, totals, day headers, balances and axis labels stay neutral.
4. **Space before lines.** Rows, sections and the frame are separated by space: 40px between sections, 12px or less inside one. A `line` is only for a side panel and the parts of a floating panel.
5. **Say each fact once per screen.** If Home names the habit with the lowest result, it does not also show a table of them.
6. **Every number leads somewhere.** A row, a cell of the heatmap, a day, a saved view: pressing it opens those trades.
7. **One filled button per view.** Small actions inside content are plain text that underlines when pointed at.
8. **A finding comes with something to do.** "Chased entries: −$1,672 over 17 trades" sits above "Make it a rule". Show the top one, and "2 more".

Test a new screen by squinting at it. If more than one place pulls the eye, something is too loud.

## Colour

- `ground` for pages, `side` for the sidebar, `raised` for the chosen row. The first two are almost the same on purpose.
- Text is `ink`, `ink-soft` or `ink-faint`. The faint one is for column heads, dates and axes.
- `gain` and `loss` are muted, and always travel with a sign or a word. They are never used for Long and Short, for candles, for the period strip or for buttons. A value that rounds to zero is neutral.
- The text that an import writes in the notes is not the trader's, so `traderNote` leaves it out.
- `pen` covers notes, plans and promises, plus the ticks that mark a note on a chart, and the focus ring. A mistake label such as "Moved stop" is a category, not the trader's words, so it stays neutral.
- `warn` is one small mark: a flag, a dot or a few words. The sentence next to it stays `ink`. It is not `loss`: a broken rule can still make money.
- Both themes are complete. Follow the system setting by default.

## Type

- One family: Instrument Sans. Thai falls back to IBM Plex Sans Thai. No monospace.
- Work happens at 13px and weight 400. Weight 500 is for headings, the main figure and the chosen account. Nothing is bolder, except the name in the corner at 600.
- Only one figure per screen is large. The page title is 20px and a section heading is 16px, so each part of a page starts with a clear step.
- Tabular figures in columns, fields and axes.
- Sentence case everywhere, including Long, Short and Closed.

## Space and density

- A table row is 35px, a control is 30px, a field is 32px. A day header is 46px, so days read as groups without a line or a band.
- Every pane pads 28px at the sides, so text in stacked panes shares one left edge.
- Labels sit above their figure. Changes since the last period appear on hover.
- Empty space below content is fine. Do not add a block to fill it.
- When a side panel opens, the list keeps its columns and the panel takes the room at the right.

## Charts

- One line, a zero line and two labels. Notes, drawdown and R are switched on when wanted, and share the same time axis.
- Candles and the period strip are grey. Position already says up or down.
- A bar always shows the number printed beside it, on a scale that starts at zero.
- Results move in steps, because they only change when a trade closes.
- No legend when a label can sit on the line. No gradient, fill, glow or smoothing.
- Under 20 trades, say "Few trades", and do not draw a conclusion.
- Money left out or chosen after the fact is called a best case, on the chart that shows it.

## Motion

- Motion answers an action. The log panel slides in over 200ms. Dragging the strip updates numbers at once, with no easing.
- Pages do not animate in and numbers do not count up.
- With reduced motion on, changes are instant.

## Icons

- 16px with a 1.5 stroke, Lucide shapes. In navigation, on icon-only buttons, before "add" actions, and for the tick and the flag. Never beside a heading.
- The mark is two trade bars and a pen dot: up, down, and what you wrote about it. `src/lib/brand-mark.ts` holds the shape, and `npm run icons` draws the icon files from it.

## Words

- Short, plain sentences to "you", in the present.
- Name things the way a trader says them: "Deepest drop", "Moved stop", "If both stop out".
- **Result** is trades only, after fees. **Balance** also counts deposits and withdrawals.
- A button says what happens, including the cost: "Log anyway, breaks 3 rules".
- Write "Dec 13" and "Dec 24, 21:37". Add the year only when it is not this year. Times are in the time zone set in Settings.
- An error says what is wrong and what fixes it: "A long needs its stop below 4,446.20."
- No description under a page title. No joking, no praise for making money.

| Instead of | Write |
| --- | --- |
| Net P&L · 38 trades · 36 closed | 36 trades, +$14.13 |
| Performance insights powered by your data | By strategy |
| You are doing great! | Kept 98% of the move while in |
| Invalid input | A long needs its stop below 4,446.20. |

## Signs that a screen has gone generic

Any hit gets redesigned.

- A grid of equal rounded cards, each with a label, a big number and a grey line
- Facts joined by middle dots
- A bright accent on buttons, tabs or the selected row
- Monospace used to look technical, or capitals in coloured chips
- A description under every title, or an icon beside every heading
- Gradients, glows, or a fade-up on load
- The same numbers on two pages

And signs that it has gone noisy:

- More than one large figure
- Green or red on anything that is not a result
- A row of tiles with a label, a figure and a change in each
- More than three actions in view, not counting navigation
- A line between two things that already have space between them

## Accessibility

- Text holds 4.5:1 on the surfaces named in its token note, in both themes. Input borders, chart lines and the focus ring hold 3:1.
- Everything works from the keyboard. In Trades: up and down move, Enter opens, N logs a trade, Command K finds.
- The period strip is a slider: arrow keys move it by a day, Shift with an arrow by five days.
- Phone controls are at least 36px high, with 40px for the main ones.
- Charts carry a text equivalent, and the same data is one press away as a table.
