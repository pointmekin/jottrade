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
| `panel`, `field` | `--card`, `--field` |
| `danger` | `--danger` |
| `candle up`, `candle down` | `--candle-up`, `--candle-down` |
| `control` | `--input`, only for a checkbox |
| `field` | `--field` |
| `ink` | `--foreground`, `--primary` |
| `ink-soft` | `--muted-foreground` |
| `ink-faint` | `--faint` |
| `pen` | `--pen`, `--ring` |
| `pen wash` | `--pen-wash` |
| `gain`, `loss`, `warn` | `--success`, `--destructive`, `--warning` |

## The idea

The numbers are ink. Your words are pen.

A broker already shows the numbers. A journal is worth opening because it also holds what the trader thought, and puts the two side by side. So the interface is neutral, money is green or red, and one blue is kept for things the trader wrote. If a screen has no blue on it, the trader has not written anything there yet.

## Two things only JotTrade has

- **The period strip.** One green or red bar for every trading day sits under the page bar, so a good week and a bad week show before you read a number. Drag across it and the whole app is about those days. There is no other date filter anywhere.
- **The rule check.** Logging a trade shows what it does to the trader's own rules, in numbers, before they commit. It never blocks. It asks why.

Protect both. A change that weakens either needs a very good reason.

## Rules that decide most questions

1. **Clear before quiet.** A new user must see what each part is, what they can press, and where they can type, without a trial press. When quiet and clear are in conflict, choose clear. A screen still has one large figure or one main action.
2. **Do not hide useful content.** A page about one thing (one trade, one review) shows all its sections. Fold only the records behind a number, and say what is inside and how many: "What these numbers count: 3 trades". A part with nothing in it is hidden, unless the trader can fill it.
3. **Colour carries data, never decoration.** It has four jobs, and no other: `gain` and `loss` say which side of zero a result is on, `pen` says that the trader wrote it, `warn` says that something needs attention, and the rest is neutral. A result has its colour everywhere: a trade, a day, a total, a line, a bar and R. Balances, prices, sizes, counts and axis labels stay neutral.
   - One figure on a screen is large and coloured. In a table, the bar or the last column has the colour, not each cell.
   - A strategy, a symbol, a session and a side have no colour of their own. The hues that are left are too close to these four for a person who is colour-blind.
   - Prefer a picture with a number to a sentence: a limit is a meter, and a share is a split bar.
4. **Space before lines.** Rows and the frame are separated by space. On a page with sections of different kinds (one trade, a review), each section is a `Panel`: a title, one line that says what it is for when the title is not enough, and a `panel` fill. A panel has no border, and no panel inside it. The two sheets of Trades, the list and the open trade, are the exception: see "Space and density". A note block is not a panel, so it can be in one. In a list of notes from different trades, each trade has its own box, with an `edge` when it is on the page. A button, a field and a choice also have a fill and no border.
5. **Say each fact once per screen.** If Home names the habit with the lowest result, it does not also show a table of them.
6. **Every number leads somewhere.** A row, a cell of the heatmap, a day, a saved view: pressing it opens those trades.
7. **A control looks like a control.** One filled button for each main action. Each other action has an `edge` around it, and its label says what happens. A text field always has a fill, also when it has text: `field`, or `pen wash` for a note with words in it. Text that opens another page has an underline or a chevron.
8. **What the page is for stays in view.** "Mark as reviewed", "Open trade", "Import" and "Log trade" do not scroll away and are not in a menu.
9. **A finding comes with something to do.** "After a loss: −$38.00 a trade, the others +$12.00. 34 trades." sits above "Make it a rule". Show the top one, and "2 more".

Test a new screen by squinting at it. If more than one place pulls the eye, something is too loud.

## Colour

- There are three levels. `side` is the lowest: the sidebar, and a box inside a panel or a dialog. `ground` is the page. `panel` is the highest: a section, a sheet, a menu and a dialog. In light a higher level is lighter, and in dark too. The contrast between the page and a panel is at least 1.08:1, so that a section shows without a border.
- `field` is for a button, a field and a choice. It shows on each level. `raised` is for the chosen row and for the band of column heads. In the trade list, a selected row and the open row are `pressed`, and the open one has a bar of `ink` at its left edge.
- Text is `ink`, `ink-soft` or `ink-faint`. The faint one is for column heads, dates and axes.
- `gain` and `loss` are muted, and always travel with a sign, a word or a side of a zero line. They are never used for Long and Short. A value that rounds to zero is neutral.
- The text that an import writes in the notes is not the trader's, so `traderNote` leaves it out.
- Candles use `candle up` and `candle down`, which are the same two hues.
- `danger` is only for an action that destroys something. The button that opens the dialog has a red edge and red text. The button that confirms is filled. A delete that can come back has no dialog: a message with "Undo" follows it.
- `pen` covers notes, plans and promises, plus the ticks that mark a note on a chart, and the focus ring. A mistake label such as "Moved stop" is a category, not the trader's words, so it stays neutral.
- A note, a promise or a plan with its own place on a page sits in a note block (`TraderNote`): `pen` words on a `pen wash` fill, with a square top left corner, as a comment has. A title above it or a small label in it says what it is. The same block holds the words while the trader writes them. An empty field stays `field`, so the wash always means that the trader wrote something.
- A note that is cut to one line in a row or a table has `pen` words and no block.
- `warn` is one small mark: a flag, a dot or a few words. The sentence next to it stays `ink`. It is not `loss`: a broken rule can still make money.
- Both themes are complete. Follow the system setting by default.

## Hidden amounts

"Hide amounts" in the account menu hides the money of the trader on this device. `useMoney` (`src/hooks/use-money.ts`) gives the format of an amount. Use it for each one.

- A hidden amount is always `••••`, for each size. The code of the currency can follow it.
- **Green and red stay, and so does the sign.** They say on which side of zero a result is, never how far. So each has one strength: a day in Calendar has the same tint for a small and a large result.
- R, percent, win rate, prices, sizes and dates stay. A line or a bar keeps its shape, because it has no scale.
- An amount stays visible in a form that the trader opens to write or change it. The forms of Trading rules and of "Test a prop challenge" are always open, so there only the field with the focus shows its limit.
- The matching step of a CSV import shows the cells of the file as they are, because the trader finds a column by its values. An amount that JotTrade reads from the file is hidden there too, except in the question that asks how to read one number.
- The words of the trader stay as they are, also when they hold an amount. The address of Trading rules keeps the limit that "Make it a rule" suggests, and the address of "Test a prop challenge" keeps the limits that the trader tried.
- While the amounts are hidden, the bar of the page has a button that shows them again.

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
- On Insights, each block is a panel. Performance shows all its blocks, and its first panel has the large figure. Habits, Strategies and Rules show all their blocks too, and a block without data is hidden.
- In Settings, each group of fields or rows is a panel. It has no picture and no colour.
- On Home, each panel answers one question. Facts that are true now share one panel, side by side, and not a card each.
- Empty space below content is fine. Do not add a block to fill it.
- Trades is two sheets: the list and the open trade. Each has a `panel` fill and a `line` around it, with 16px of `ground` between them. They share the width: the open trade takes 38% of it, from 384px to 608px, and the list takes the rest.
- The list sheet holds what belongs to the list: the search and the filters at the top, then the column heads in a band, the rows and the total. A `line` separates one day from the next, so the eye can follow a row to its result.
- The columns fill the sheet as in a ledger: when and what at the left, the words in the middle, the money at the right edge above the total. Extra columns come after the money.
- In the list, each R has a bar from one zero line. The bar has the colour, and the result next to it is `ink`. A trade without an R has its colour on the result. In a narrow list, and with the extra columns, a thin bar is below the R.
- On Trades, search and filters are one group of filled controls. The other pages have one "Filter" button in the page bar, and a chip with a cross for each filter that is set, so the content starts under the strip. A filter that is set shows its value and a cross on a `pressed` fill with an `edge`.

## Charts

- One line, a zero line and two labels. Notes, drawdown and R are in the chart menu, and share the same time axis.
- A limit is a neutral meter that fills as it is used, with the words for what is left. A limit that counts trades has one step for each, and the words say how many are used: "1 of 3".
- A split bar shows two parts of one whole, won and lost. The numbers are next to it.
- The average win and the average loss are two bars from one zero line, each with its amount.
- A time axis always names its first day.
- A picture without data is not drawn. An open trade without a price has no line.
- Candles are green and red, as on a trading platform. The bars of the period strip use `gain` and `loss`: up from the line, or down.
- On the trade page, the trader can choose the TradingView chart. It has the place, the height and the colours of the JotTrade chart.
- A bar always shows the number printed beside it, on a scale that starts at zero.
- Results move in steps, because they only change when a trade closes.
- On the trade page, the chart has the prices, so the sections below it do not draw them again. "Fills" shows only when its rows say more than the facts of the trade.
- No legend when a label can sit on the line. No gradient, glow or smoothing. The area between a result line and zero can have a flat fill: `success-wash` above, `destructive-wash` below.
- A figure that is easier to see than to read gets a small picture next to it: the result between the stop and the target.
- Under 20 trades, say "Few trades", and do not draw a conclusion. A table or a chart says it one time, below. The part with few trades has a hollow bar, a hollow point or a faded cell. When every part has few trades, none has the mark, and the line says "every row".
- On Insights, the picture comes before the numbers. In a table of groups, a thick bar from one zero line has the colour, and the result next to it is `ink`. In a narrow space the bar goes below the name.
- Money left out or chosen after the fact is called a best case, on the chart that shows it.

## Motion

- Motion answers an action: 150ms for a press or a colour, 250ms for a menu, a swap or a sliding choice, 300ms for a panel. Everything uses `ease-smooth`, a fast start and a soft stop. The timing comes from [transitions.dev](https://transitions.dev).
- A choice never changes the size or the place of another. Show it with a fill, not with an added icon.
- A mark that changes swaps in place, as the review tick does. The log panel slides in over 200ms. Dragging the strip updates numbers at once, with no easing.
- Pages do not animate in and numbers do not count up. Only the landing page has scenes that play.
- With reduced motion on, changes are instant.

## The landing page

The landing page is the one page for a person who does not know JotTrade yet. `/ai-tools` has the same look and the same invented trader. There, a question that the trader asks an AI tool is a note block, because it is the trader's words. The landing page keeps the colours, the font and the words of the app, and differs in four things.

- **Large titles.** Section titles use `--poster`, up to 100px, at weight 500. The second line steps to the right.
- **Real parts.** A picture is built from the app's own parts, sentences and rules, never from an image. All of them show one invented trader (`src/lib/landing-sample.ts`), so the same figure is the same everywhere. The page says that the trades are invented.
- **A scene plays one time.** It starts when it comes into view, runs on its own clock, and stays finished. Nothing in it covers the text of another section, at any width. The hero holds still.
- **The scroll plays two demos, touch takes over.** Only the rule check and the period strip stand still and follow the scroll. The scroll never moves the page itself. When the visitor touches a control, it is theirs and the scroll leaves it alone.

A title says what the visitor can do or see, in plain words. It names the feature, and it makes sense without the picture. The text under it says how the feature works. Do not use a slogan, a metaphor or a joke that needs an explanation.

`pen` keeps its meaning: it writes only what the trader adds. Its strokes underline or circle one thing in a section.

The style sheet starts with the finished scene. Without scripts or with reduced motion, it stays that way. In a window lower than 600px, no scene stands still. Move only `transform`, `opacity`, `clip-path` and the line of a pen stroke.

## Swiping

- Only Catch up has a swipe. A swipe always has a button that does the same, always in view, and a key.
- Right is done, left is later. Both can be undone, so nothing asks "Are you sure?".
- The card follows the finger. It counts after a third of the width, or a flick. Before that it goes back and nothing is saved.
- A finger moves only the card, never the page. A card scrolls only when its words do not fit.
- When it counts, the label fills with `ink` and its button lights up. Never in `gain` or `loss`: an answer is not a result.
- A card leaves in 220ms. The next one is already behind it, with its chart.
- The two answer buttons are 48px high. Nothing else is.

## An invitation

- Catch up is the only work that the app asks for, and only while trades wait. It is a `field` block with `ink` words, never a filled button, a badge or a dot.
- It offers the next step, not the backlog: "Review 10 trades". The number that waits in all is on Reviews only.
- It says how to stop. It does not say that the trader is late.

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
- Prices are rounded for the instrument, with a tenth of a pip for a forex pair and four decimals at most for the rest: `1.09750 USD`, `149.500 JPY`, `4,083.253 USD`. Edit fields keep every digit. `formatInstrumentPrice` does this.
- A set of choices has a question or a name above it, and one line on what the choice does.
- No description under a page title. No joking, no praise for making money.

| Instead of | Write |
| --- | --- |
| Net P&L · 38 trades · 36 closed | 36 trades, +$14.13 |
| Performance insights powered by your data | By strategy |
| You are doing great! | You kept 98% of the best move while the trade was open |
| Invalid input | A long needs its stop below 4,446.20. |

## Signs that a screen has gone generic

Any hit gets redesigned.

- A grid of equal rounded cards, each with a label, a big number and a grey line
- Facts joined by middle dots
- A bright accent on buttons, tabs or the selected row
- Monospace used to look technical, or capitals in coloured chips
- A description that only repeats its title, or an icon beside every heading
- Gradients, glows, or a fade-up on load
- The same numbers on two pages

And signs that it has gone noisy:

- More than one large figure
- Green or red on anything that is not a result, a candle or a destructive action
- A table where more than one column is coloured
- A row of tiles with a label, a figure and a change in each
- More than three actions in view, not counting navigation

## Accessibility

- Text holds 4.5:1 on the surfaces named in its token note, in both themes. Checkbox borders, chart lines and the focus ring hold 3:1. A field has a label and a fill, and no border until it has the focus or an error.
- Everything works from the keyboard. In Trades: up and down move, Enter opens, N logs a trade, Command K finds.
- The period strip is a slider: arrow keys move it by a day, Shift with an arrow by five days.
- Phone controls are at least 36px high, with 40px for the main ones. Each button and link takes a tap in an area of 44px (`touch-area`), also when it looks smaller. A row that opens something is 44px high.
- Charts carry a text equivalent, and the same data is one press away as a table.
