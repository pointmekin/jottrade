# Metric definitions

This file defines each performance metric in JotTrade. The code is in `src/lib/analytics.ts` (totals and curves), `src/lib/risk-metrics.ts`, `src/lib/group-summary.ts`, `src/lib/finance.ts` and `src/lib/trade-risk.ts`. The in-app definitions (the info buttons) use the same words.

## Scope

- **Account.** Every metric reads the active account (portfolio), or several accounts together. See "All accounts".
- **Period.** Home and Insights read the selected period. A trade belongs to the period of its exit time. A closed trade without an exit time uses its entry time.
- **Scope date.** The journal, the trade CSV, the dashboard and the calendar use one period rule: a `CLOSED` trade by its exit time (its entry time without an exit time), and every other trade by its entry time, also when it has a stale exit time. Under a trade attribute filter, trade metrics read only the matching trades and leave out adjustments; balance metrics stay account-wide.
- **Period strip.** The bars come from the calendar rules (`groupTradesByDay`), so a partial exit counts on its own day. For the same days, account and filters, the bars add up to Net P&L. One exception: without a trade attribute filter, Net P&L on Home also has the broker adjustments. They are not trades, so the calendar and the strip leave them out. The menu of the strip names the scope date rule.
- **New visit.** An address without a period opens on the last 90 days. A saved view without a period is all time.
- **Day.** Every number per day, week or month uses trading days. See "Trading day".
- **Currency.** Money is in the account currency.

## Trading day

Each account has the hour at which its trading day ends (Settings, Reviews: "My trading day ends at", `portfolios.day_ends_at`, issue #145). It is a whole hour in the time zone of the account. The default is midnight. `src/lib/trading-day.ts` answers "which trading day is this?" and gives the first and the last instant of a day. `src/db/trading-day-sql.ts` is the same rule in SQL, and a test compares the two.

- **From 01:00 to 11:00**, the day ends on the next date. With 05:00, a trade at 01:00 on Wednesday counts on Tuesday.
- **From 12:00 to 23:00**, the day ends on its own date. With 17:00, a trade at 18:00 on Tuesday counts on Wednesday, as forex days in New York do.
- **Which time zone.** With midnight, each page keeps the zone that it had before the setting: the period strip, Calendar, Trades and Insights use the time zone of the browser; Reviews, the rules and "Today" on Home use the time zone of the account. With another hour, every page uses the time zone of the account and that hour. The setting says so when the two zones differ.
- **Weeks and months** are made of trading days. "This month" starts with the first trading day of the month.
- **Weekday** is the weekday of the trading day. **Hour** is the hour on the clock, so a trade at 01:00 is in the group 01:00 of the day before. A trading session has its own clock: see "Trading sessions".
- **Partial exits** count on the trading day of each exit in Calendar and in the strip.
- **Dates next to a time** ("Mar 11, 01:00") are the date on the calendar. They use the time zone of the page. Forms read a date and a time on the clock of the device, and a hint says so when the page shows another zone. "Edit facts" of a trade is the exception: its fields are in UTC and say so. A date alone, as in a heading, is the trading day.
- **Daylight saving time.** A trading day can have 23 or 25 hours. When the clock skips the end hour, the day ends at the moment of the skip. When the hour comes twice, the day ends at the first one. No day is dropped or repeated.
- **Totals.** The setting moves trades between days. The total of all time does not change. The total of a shorter period can change at its first and its last day.

## All accounts

"All accounts" in the account menu adds accounts together (issue #146). Each page names the accounts that count, and the ones that do not. An archived account does not count.

- **Which accounts count.** The accounts of one currency. JotTrade does not convert money, so it never adds two currencies. Demo accounts count only with "Include demo accounts". An account in another currency is left out and named with its currency.
- **Sums.** Net P&L, trades, wins, losses, days, deposits, the balance, the floating result, "Today" and the bars of the strip are the sums of the counted accounts, with the same filters.
- **Trading day.** A trade counts on the trading day of its own account. So each day, week and period is the sum of the same day, week and period of the accounts. The presets ("Last 7 days") end on the latest "today" of the accounts. The week starts on the day that all accounts share, else on Monday.
- **Rates.** Win rate, profit factor, payoff, average trade, average R and hold time come from all trades together. They are not the average of the accounts.
- **Lines.** On each day, the line is the sum of what every account has at the end of its own day.
- **Deepest drop and max drawdown** are the largest fall of the added line, in money. This is not the sum of the drops of the accounts: one account can gain while another one loses. There is no percent.
- **Not shown.** "Sizing after a loss" and the usual risk compare amounts of money, so the mix of a large and a small account would decide them. Sharpe and the drawdown percent divide by a balance. For accounts with different or missing deposits, that number has no clear meaning. The page says to choose one account. The percent of one month is the exception, because it has one balance, at the start of the month. See "Each month".
- **R** stays the result of a trade ÷ its own original risk, so it is the same with one account and with all.
- **Habits** ("after a loss", the order in a day, the wait) compare a trade with the trades of its own account. The longest streaks count all trades in the order in which they closed.
- **Limits and rules** belong to one account and are never added. Home names an account that reached a limit, or that has 25% or less of a limit left.

## Trade outcomes

- A trade is **realized** when its status is `CLOSED`. `OPEN` and `PENDING` trades are not in any P&L total.
- **Win**: net P&L > 0. **Loss**: net P&L < 0. **Breakeven (scratch)**: net P&L = 0. An account can also count a small result as breakeven. See "Breakeven range".
- **Win rate** = wins ÷ (wins + losses). Breakeven trades are out of the numerator and the denominator, because a scratch is neither a win nor a loss. Every screen uses this rule. With no win and no loss, the win rate is unavailable (`—`).
- **Win rate that you need** = average loss ÷ (average win + average loss) × 100. With this win rate, the average win and the average loss cancel each other. An average win of $300 and an average loss of $100 need 25%. It is beside the win rate in Insights and on the page of a strategy, and in the detail of the win rate on Home. It is not a verdict. It is not shown without a win or without a loss. With fewer than 20 wins and losses, it says "Few trades".
- **Profit factor** = gross profit ÷ gross loss, by the sign of net P&L. It is unavailable with no loss.

### Breakeven range

An account can have a range (Settings, Accounts, "Count as breakeven when the result before fees is within", issue #240). It is off at the start. The columns are `portfolios.breakeven_within` and `portfolios.breakeven_unit`. `outcomeOf` in `src/lib/trade-outcome.ts` is the one rule. `tradeOutcome` in `src/db/trade-outcome-sql.ts` is the same rule in SQL, and a test compares the two.

- **Rule.** A closed trade is breakeven when its result before fees is not further from zero than the range. Each other trade is a win or a loss by the sign of its net P&L.
- **Edge.** A result that is equal to the range is in it. With $5, a result of $5.00 or -$5.00 before fees is breakeven, and a result of $5.01 is not. The comparison permits half a cent, because an exit rounds its net P&L to cents and the saved fees are not rounded. A position with fills permits half a cent for each fill after the first. So three exits at the entry price are breakeven with a range of 0. A position with three or more fills can thus be in the range with a result that is a cent or more above it.
- **Zero.** A range of 0 counts only a close at the entry price as breakeven. An empty field turns the setting off.
- **Result before fees** = net P&L + the saved fees. The saved fees of an imported or synced trade are its commission and its swap together. A manual trade has the fees that the trader typed. When the fees are not known, net P&L is the result before fees.
- **R.** A range in R is a part of the initial risk of each trade: 0.1R of a risk of $200 is $20. A trade without a known risk in the account currency counts by its net P&L, as with the setting off. A range in money does not read the risk.
- **Partial exits.** The rule reads the whole position at its final close. A partial exit alone is not a win or a loss.
- **Streaks.** A breakeven trade ends a streak, as a net P&L of zero always did.
- **All accounts.** Each trade uses the range of its own account.
- **Currency.** A range in money is in the account currency. JotTrade does not convert it, so the currency of the account is fixed while it is set.
- **What changes**: wins, losses, breakeven trades, the win rate, the win rate that you need, the payoff ratio, the streaks, the time held by winners and losers, and the groups "after a loss", "after a win" and the wait, also as a filter and in a saved view. The tools of an AI connection read the same rule.
- **What does not change**: net P&L, the average trade, the profit factor, R, the balance, the drawdown, Sharpe and the returns. They count each fee. The pages say so while the setting is on.
- **Rules.** The trading rules do not read the range. The cooldown ("wait after a loss") starts after a trade with a net loss, also when this trade counts as breakeven. So saved rule checks stay true, and a looser range cannot make a rule softer.
- **Reviews.** A review saves the outcome of each trade when it is finished, and keeps it after the setting changes. A review from before the setting counts by net P&L. A draft uses the setting of now.

## Floating result

- **Floating result** is what an open position gains or loses at its last price.
  - Binance: the broker gives it. It is `unRealizedProfit` at the mark price. Fees and funding are not in it.
  - Exness: the API gives no floating result, so JotTrade calculates it (`src/lib/exness-result.ts`) with the [formula that Exness publishes](https://www.exness-api.com/trading/guides/formulas-calculations.md): volume × price move × contract size. The price is the close of the newest one-minute candle: the bid for a long, the ask for a short. Swap and commission are not in it. It can differ from the Exness app, and the page says so.
- It is never in Net P&L, win rate, R, drawdown, Sharpe, the balance, the calendar, the rules, a review or an export. It is in a table of its own (`broker_position_prices`) that only the open trade page reads. The trade keeps an empty net P&L until it closes.
- It is in the account currency. JotTrade does not convert it. When the result or the instrument is in another currency, or when the broker does not return the data, the page shows the reason and no number. It never shows zero for a missing result.
- Each successful sync replaces the prices of all open positions, with the time of the reading. For Exness this is the start of the candle, not the time of the sync. A position that closed keeps none. A failed sync keeps the last price and its time.
- A price that is more than one minute old shows its age.
- A manual trade has no live price.

## Two curves

| Curve | Moves with | Does not move with |
|---|---|---|
| Balance | trades, broker adjustments, deposits, withdrawals | — |
| Trading P&L | trades, broker adjustments | deposits, withdrawals |

Broker adjustments (swaps, dividends) are trading results, so they are in Net P&L. A deposit or a withdrawal changes the balance only. The equity chart shows either curve.

## Risk metrics

- **Max drawdown**, "Deepest drop" in Insights, is the largest fall of trading P&L from an earlier high, at the end of each day. A loss that is won back on the same day does not count. A deposit or a withdrawal moves the high by the same amount as the balance. Thus a cash flow never creates or hides a drawdown in money.
  - **Percent.** The percent of a fall divides it by the balance at its high. JotTrade finds the largest percent apart from the largest amount. Example: a balance falls from $1,000 to $500, then the trader deposits $99,500 and loses $600. The largest amount is $1,100 and the largest percent is 50%. When the two are not the same fall, the app shows the days of each, from the day of the high to the day of the low.
  - **Cash flows and the percent.** A deposit raises the high by its amount. A withdrawal takes the same share from the fall and from the balance, so the percent stays the same. Example: after a fall from $1,000 to $500 the trader withdraws $400. The fall stays 50%, not $500 of $600. So a cash flow never raises a percent, and never removes one that was reached. A deposit during a fall makes the later percents of that fall smaller. This is also so when a withdrawal comes back during the fall.
  - **Same day.** The daily results have no times. A deposit counts before the result of its day, and a withdrawal after it. A loss after a withdrawal, or before a deposit, on the same day can thus show a percent that is too small. JotTrade uses the net of the deposits and withdrawals of a day, so a day with both can show a percent that is too large.
  - **Before the first deposit.** A fall before the first recorded deposit counts for the percent only when it is the largest in money, because its high is only profit. Its percent can be above 100%. Without a recorded deposit, this is the rule for every fall. JotTrade looks for the first deposit in all cash flows of the account, so the selected period does not change the rule.
  - **Equal percents.** When two falls have the same percent, to two decimals, JotTrade uses the one that is the largest in money.
  - The percent is unavailable when no such fall has a positive balance at its high.
- **Sharpe ratio** is the annualized Sharpe ratio of daily account returns.
  - A day's return = trading P&L of the day ÷ (previous balance + same-day deposits and withdrawals).
  - Eligible days are every weekday from the first active day to the end of the period, plus active weekend days. The period ends today at the latest. An idle weekday is a zero return. A day without positive capital is not eligible.
  - Risk-free rate is 0. The standard deviation is the sample one (n − 1). Annualization is √365 when the period has a result on a weekend day, and √252 when it has none.
  - A weekend day is a Saturday or a Sunday trading day with a trading P&L that is not zero. It comes from the same daily results as the returns: the same period, the closed trades and partial exits of the whole account, the broker adjustments, and the same trading day (see "Trading day"). A deposit, a withdrawal or an entry on a weekend day does not decide it. An idle weekend day stays out of the returns with both rules.
  - It is unavailable below 20 eligible days, or when every return is equal. The app shows the day count.
  - Only realized P&L counts. Open positions are not marked to market, so the value can be higher than a mark-to-market Sharpe.
- **Payoff ratio**, under "Average win and loss" in Insights, = average win ÷ absolute average loss. Breakeven trades are out, also the ones in the breakeven range of the account. It is unavailable without at least one win and one loss. It is not a reward-to-risk ratio.
- **Initial risk** = absolute entry-to-initial-stop distance × original quantity × saved contract size × entry-time quote-to-account FX. It excludes fees, swaps and slippage. The saved plan keeps the original inputs, currencies, conversion source and reviewed balance. Missing stop, confirmed instrument specification or required FX makes monetary risk unavailable. Missing or zero balance makes only risk percent unavailable.
- **Initial account risk percent** = initial risk ÷ user-reviewed balance at entry × 100. "Log trade" suggests the recorded balance from all history; the user must review it, especially for a backdated entry.
- **Suggested size** ("Log trade" and the command palette, for an open trade) = the smallest room ÷ the initial risk of one lot or unit, rounded down to a step of 0.01 (0.001 for a symbol quoted in USDT). The rooms are:
  - max risk per trade (amount, and % of the reviewed balance) minus the open risk in the same symbol;
  - the daily loss limit plus the realized P&L of the day, minus the open risk of all trades in the account. The room must stay above zero, because the rule breaks at the limit;
  - the overall room of a prop challenge, minus the open risk of all trades in the account.

  The open risk of a trade uses its current stop (the management stop, else the initial stop) and the quantity that is still open. It is zero when the stop is past the entry. When a needed fact is unknown, there is no size. The stored rule check does not read open risk: it reads one trade alone.
- **Planned RR** = favorable entry-to-original-target distance ÷ entry-to-initial-stop distance. It describes the original plan and ignores costs.
- **Realized net R** = stored closed net P&L ÷ positive saved initial risk. Fees remain in the numerator. A closed trade with zero net P&L shows 0R. Open trades, missing risk or P&L, and a changed account currency show an unavailable reason. **Average R** is the mean over the trades that have an R. A page says how many do ("138 of 154 closed trades have an R"). The spread rounds each R to the nearest 0.5R; the first and the last bar also hold everything beyond them.
- Current management stop, target and quantity do not resize initial risk. An explicit original-plan correction requires a reason, checks the trade revision and appends the complete previous and replacement plan to history. Legacy and imported trades have no inferred original plan; a user can attest one without changing broker P&L.
- A manual close uses its actual exit-time conversion, separately from entry risk FX. For example, EURJPY at 169 with stop 168, 0.15 lots and entry JPY/USD rate 1/150 has 100 USD initial risk. Exit at 171 with exit rate 1/160 and 5 USD fees gives 182.50 USD net P&L and 1.825R. Imported trades retain broker-reported net P&L.
- **Avg hold time** is the mean time from entry to exit of the closed trades in the period. A trade without an exit time is left out, and the page says how many are ("1 trade has no exit time"). It is unavailable when no trade has an exit time. "Time held" of the winners and the losers uses the same rule.

## Habits

The code is in `src/lib/habits.ts`, `src/lib/habit-finding.ts` and `src/lib/insights.ts`. Every group counts closed trades in the scope, each with its whole net P&L.

- **Habits of a trade**: each of its mistakes, "No strategy" (no strategy is set; left out when no trade in the scope has a strategy) and "Broke a rule" (the stored rule check at entry is Violated). A trade can have more than one, so the rows do not add up.
- **Coverage**: "12 of 40 closed trades have a mistake set" counts the mistakes only. A trade with two mistakes counts once.
- **Finding**: a group that lost money and stands out from the other closed trades in the scope. `habitRows` in `src/lib/habit-finding.ts` decides it once, on the server. Home, Habits and "What if you had skipped" read the answer with `isFinding`. Only a finding gets an action. All of these must be true:
  - The group has at least 20 trades, and at least 20 trades are outside it (`FINDING_MIN_TRADES`).
  - The total net P&L of the group is below zero. A group that made money, but less than the others, is not a finding.
  - The average of the group is below the average of the others by more than 2.5 times the chance spread. The chance spread is `s × √(1/n + 1/m)`: `s` is the standard deviation of the net P&L of all closed trades in the scope, `n` is the number of trades in the group and `m` is the number outside it. This is how much two averages usually differ when the trades are put in the two groups at random. The factor is 2.5 because Home picks the worst of many groups.
  - The result does not come from one trade. The last two conditions must also be true without the worst trade of the group, and without the best trade of the others.
  - The group has the lower average in the first half and in the second half of the closed trades, in the order of the close. Each half must have a trade in the group and a trade outside it.
- **False findings**: chance can still make a finding. `habit-finding.test.ts` makes 400 invented traders with random results and no habit, and permits a finding for at most 1 in 10 of them, with 40, 100 and 240 trades.
- **Few trades**: a group under 20 trades. This is a convention, not a statistical test.
- **Without these trades**: the total net P&L of the closed trades in the scope, without each trade that has one or more of the chosen habits. A trade leaves the line once. The line moves on the trading day of the last exit. It has no broker adjustments and no partial exits of open positions, so it can differ from Net P&L on Home. It is a best case, chosen after the fact: it assumes that nothing else changes.
- **After a loss, after a win**: the first entry in the account after the exit of a losing or a winning trade. A trade in the breakeven range of the account is neither one. An entry at the same time as the exit does not count as after it. A trade that follows both is "After a loss". All others are "Other trades". The three groups add up to the scope.
- **Order in the day**: the place of the entry among all entries of the account on that trading day, with open trades and without pending orders. Equal times order by id.
- **Wait after a loss**: the time from the latest losing exit to the entry, for the trades in "After a loss". A window includes its start and not its end.
- **Added to a losing trade**: a trade with an entry at a worse price than the average entry of what was still open in the same account, symbol and side. Worse is below the average for a long and above it for a short. The same price is not worse. `losingAdds` in `src/lib/losing-add.ts` finds it from the saved trades each time. Nothing stores it.
  - The entry can be a later fill of one position, or a separate trade while an earlier one is open. A position counts once, also with several such entries. The rows of a grouped position do not count again.
  - The average uses the size that is still open. An exit takes its part away at the average entry of its own trade, as in a position with several fills. It uses the sizes as they are saved, so it needs one unit for a symbol.
  - All entries of one moment in a file or a sync are one entry. So two rows of one entry, which a broker reports after a partial close, are not adds to each other. An exit at the moment of an entry comes first, so an entry at the close of the trade before is not an add. One trade keeps the order of its own fills. A trade that the trader typed has only minutes, but its saved order is known: the trade that was saved first comes first. So a second buy below the first one in the same minute is an add. A new trade comes last in its minute.
  - A Binance trade is a whole position with its average price. Its entries come from the ledger of the sync (`broker_deals`). After a disconnect, or for a position that is older than the ledger, they are not known.
  - **Not known**: the trade opened while another one was open, and a fact is missing: its price, the price or size of an earlier entry, or the time when an earlier trade closed. An entry with nothing open before it is never an add, also without a price. Habits says how many closed trades are not known. They are in neither side of the comparison, so they do not count as good.
  - Pending orders and trades in the bin do not count.
  - It is a fact from the prices and not a judgement: some traders plan their entries in steps. The mistake "Averaged down" is the trader's own mark. Neither one changes the other.
- These groups read the whole account, so a filter does not change the group of a trade. A partial exit is not an exit here: a trade wins or loses when it closes.

## Returns

| Name | Formula | Where |
|---|---|---|
| Price return | signed (exit − entry) ÷ entry × 100 | Stored as `return_percent` for imported and manual trades. Shown in the journal. |
| Notional return | net P&L ÷ entry notional in account currency × 100 | Not shown. Manual trades stored it before issue #8. |
| Account return | net P&L ÷ account balance at entry × 100 | Calculated on request by `computeAccountReturn`. The database adds up the balance (`src/db/balance-at-entry.ts`). Shown on the trade page. |

"Signed" means the sign flips for a short, so a profitable short has a positive price return. Price return ignores fees, leverage, swaps and currency conversion.

The **balance at entry** is every deposit, withdrawal, adjustment and closed trade realized before the entry time. A trade that is open at the same time and closes later is not in it. The account return is unavailable for a trade that is not closed, or when the balance at entry is not positive. The journal list does not show it, because each row needs the full account history.

## Each month

Insights, Performance has a table with the result of each month (`src/lib/monthly-results.ts`, issue #219).

- **Which months.** All months of the account, and always whole months. The period of the strip does not cut them, as in Calendar. The trade filters do apply.
- **Result of a month** = the exits of the month, partial exits included, after fees. This is the sum of the days in Calendar for the same month, filters and accounts. Broker adjustments are not in it, as in Calendar. The page says so when the account has one.
- **Trades.** For the same days, Trades gives the same result. One exception: Trades counts a position once, when it is closed, in the month of its last exit. Here and in Calendar, each exit counts in its own month. So the two differ when a position has exits in two months, or has a partial exit and is still open. The page then says so.
- **Day.** The trading day of the account decides the month. See "Trading day".
- **Percent of a month** = the result of the month ÷ the balance of the whole account at the start of the month × 100. That balance is every deposit, withdrawal, adjustment and exit before the first trading day of the month.
- **Deposits and withdrawals** are not a result. One in the month does not change the percent of that month. It is in the balance at the start of the next month. So a large deposit early in a month, with larger trades after it, gives a large percent.
- **No percent.** The month then shows its amount, and a sentence below the table gives the reason:
  - No deposit is recorded before the month. The balance would hold only results, so it is not known.
  - The first deposit came in the month, because the account started in the middle of it.
  - An account with a result in the month started it with a balance of zero or less. With several accounts, one such account is enough, because its result has no balance behind it.
  - A closed trade of the month, or an earlier one, has no result. Then the result or the balance is not known.
- **No result.** A month without a closed trade or an exit is empty. It is never zero.
- **Partial exits only.** The month shows its amount, and a sentence says that no trade closed. It opens Calendar, because Trades lists a position in the month of its close.
- **Year.** The amount is the sum of the months. The percent multiplies the months: +10% and then +10% is +21%. So a deposit in the year does not change it. When a month of the year has no percent, or lost the whole balance, the year shows its amount.
- **All accounts.** The sum of the results ÷ the sum of the balances at the start of the month. An account in another currency is left out, as on each page. An account that has nothing yet adds nothing. When the balance of one account is not known, the month has no percent.
- **Filter.** The result is from the trades that match. The balance stays the whole account.

## One figure over time

Insights, Performance draws one figure by week or by month (`src/lib/figure-over-time.ts`, issue #219): win rate, profit factor, average R or average trade.

- It uses the closed trades of the period and the filters, by the trading day of the close. The formulas are the ones of the whole period. The win rate and the profit factor come from `countResults`, as the figures under "Risk and result".
- The win rate uses the breakeven range of the account of each trade. See "Breakeven range". The profit factor, average R and average trade do not use it.
- A week starts on the day that the account chose in Settings, Reviews. With several accounts it is the day that all share, else Monday.
- The period can cut the first and the last point. The point then names its days.
- **Few trades**: a point with fewer than 20 trades is hollow, its line is dashed and faded, and its text says "Few trades". For average R, only the trades with an R count.
- A week or a month without the figure has no point, and the line has a gap. Examples are a week without trades, and a profit factor without a losing trade.

## Strategy totals

The tables of Insights and the page of one strategy use one aggregation, `summarizeGroup`. For the same period and filters, they show the same trade count, average P&L and win rate. The test "strategy reconciliation fixture" in `src/test/group-summary.test.ts` checks this on 80 trades.

The tag table on Habits uses the same aggregation over the closed trades in scope, grouped by tag (`summarizeTagGroups`). A trade with 2 tags is in both groups, so the groups can add up to more than the scope. Trades with no tag are in no group. Under a tag filter, a row asks for the tags of the filter and its own tag, and has no link when the address cannot say that. The difference between groups is an association in the journal, not a cause.

The page of one strategy also splits the same closed trades by plan adherence (`summarizeAdherence`). The bucket of a trade comes from `tradeAdherence` in `src/db/trade-filter.ts`:

- "Followed" or "Broke": the result of the saved playbook check, when the check `strategyId` equals the trade `setup_id`.
- "Not checked": no check, or a check for another strategy.

The three buckets add up to the "all" totals. The journal `adherence` filter uses the same expression, so "Open N trades" shows the same closed count and net P&L. "Followed" is the trader's own answer, not a measured fact.

"Result by plan adherence" on Habits uses the same buckets for all closed trades in scope (`summarizeCheckGroups`). "Result by the check at entry" on Rules splits the same trades by the entry check stored on `trades.rule_check`. The bucket comes from `tradeRuleCheck` in `src/db/trade-filter.ts`: "Violated" when a rule is violated, else "Unknown" when a rule is unknown or the check could not read the rules, else "Pass" when a rule passed, else "Not checked" (no check, or no rule set). The journal `ruleCheck` filter uses the same expression. Each trade is in one bucket, so the bars add up to the scope. A bucket with no trades has no bar.

Each of these 3 insight charts shows its annotated share: the closed trades in scope with at least one tag, with a plan check (not "Not checked"), or with a rule check (not "Not checked"), out of all closed trades in scope (`countTagged`, `countChecked`). A trade with 2 tags counts once. The share shows how much of the scope the groups describe; trades with no annotation can differ from the others. The footer "This is what happened in your past trades. It doesn't prove a cause or predict the next one." shows on each insight chart. There are no p-values or confidence numbers.

"Tag findings" under the charts (`tagFindings` in `src/lib/insights.ts`) lists the same top 10 tags. For a tag with at least 20 closed trades (`FINDING_MIN_TRADES`), it shows the difference: the tag average net P&L per closed trade minus the average of all closed trades in scope. Each average is rounded to cents first. The comparison is the whole scope, so it includes the tag trades. A tag with fewer trades shows "Not enough trades (N of 20)". 20 is a convention, not a statistical test. The difference is not a cost and not a recoverable profit. Both cohorts are links to the journal.

"Sizing after a loss" (`sizingAfterLoss` in `src/lib/insights.ts`) splits the closed trades in scope in 2 groups. "After a loss" holds each trade that is the first entry in the account (all positions of the user, not pending, any filter) after the exit of a closed trade with a negative net P&L. "Other" holds all other closed trades in scope. For each group, it shows how many trades have an initial risk amount above 0 in the account currency (the currency in the risk snapshot, as for realized R) and the median of these amounts, rounded to cents. A trade without an initial risk is unknown: it stays in the group count but not in the median. When each group has at least 20 trades with an initial risk, it shows the change: the "After a loss" median divided by the "Other" median, minus 1, as a whole percent. Else it says that there are too few trades to compare. The page calls the median "your usual risk" and draws the two amounts as neutral bars from zero. The next entry can be on a later day. The "After a loss" trades open with the `habit=after-loss` filter; the "Other" group has no filter of its own, but the 2 groups add up to the closed trades in scope, which is a link.

"Session findings" (`sessionFindings` in `src/lib/insights.ts`) puts each closed trade in scope in 1 session by its entry time. See "Trading sessions" below. For each session, the difference is its average net P&L per closed trade minus the average of all closed trades in scope, rounded to cents, as for "Tag findings". A session with fewer than 20 closed trades shows "Not enough trades (N of 20)". The sessions and "Other" add up to the closed trades in scope, which is a link.

### Trading sessions

The trader has one list of sessions (Settings, Trading sessions, issue #218). Each account and "All accounts" use this list. The session table, the heatmap, the findings, the `session` filter and the AI tools read it.

- **A session** has a name, a start, an end and a time zone. It includes its start and excludes its end. Its times are on the clock of its zone, so it moves with daylight saving time there. A trade at 08:30 in London is in the London session in January and in July. The time zone of the page and the end of the trading day do not change it.
- **Midnight.** An end before the start is on the next day.
- **Which time.** The entry decides, also for a trade that is still open. Each trade has an entry time. A CSV file with a date and no time gives 00:00 in the time zone of the import.
- **Other** holds each trade outside the sessions. So each trade is in one group, and the groups add up.
- **Overlap.** The app refuses two sessions that share a minute on any of the next 366 days. It reads the clocks at 12:00 UTC of each day, so it accepts two sessions that share time only in the night of a clock change. Two cities can change their clocks in different weeks, so "London until 13:00" and "New York from 08:00" share one hour in some weeks. The message gives the first day and the minutes. Then, and if a country changes its clock rule later, the first session in the list gets the shared minutes.
- **The same rule two times.** `sessionOf` in `src/lib/trading-session.ts` and `sessionCondition` in `src/db/trade-habit.ts` read the same list. `trading-sessions.integration.test.ts` compares them on each clock change of 2026.

The sessions that JotTrade starts with:

| Session | Before #218, in UTC on each day | Now | Now in UTC, in winter | Now in UTC, in summer |
| --- | --- | --- | --- | --- |
| Asia | 00:00 to 08:00 | 09:00 to 16:00 in Tokyo | 00:00 to 07:00 | 00:00 to 07:00 |
| London | 08:00 to 13:00 | 08:00 to 12:00 in London | 08:00 to 12:00 | 07:00 to 11:00 |
| New York | 13:00 to 21:00 | 08:00 to 17:00 in New York | 13:00 to 22:00 | 12:00 to 21:00 |
| Other | 21:00 to 24:00 | All other times | 07:00 to 08:00, 12:00 to 13:00, 22:00 to 24:00 | 11:00 to 12:00, 21:00 to 24:00 |

So these entries are in another group than before:

- In winter: 07:00 to 08:00 UTC goes from Asia to Other, 12:00 to 13:00 from London to Other, and 21:00 to 22:00 from Other to New York.
- In summer: 07:00 to 08:00 UTC goes from Asia to London, 11:00 to 12:00 from London to Other, and 12:00 to 13:00 from London to New York.
- In the weeks when only New York has summer time, London is 08:00 to 12:00 UTC and New York starts at 12:00 UTC.

London ends at 12:00 because New York starts at that moment in those weeks. Asia ends at 16:00 in Tokyo because London starts at that moment in summer. A trader who had trades before the change sees one message about it in Insights, until they press "Got it" or save a list.

A session keeps its key when the trader renames it, and the three sessions have the keys of the old groups. So an old address and an old saved view still open the session. A session that the trader removed has no trades: the filter says "Session: no longer in your list". A saved view opens without it and says so.

`scripts/reconcile-metrics.ts` runs the same check on a real database. It reads every account in one read-only transaction and compares the headline and the strategy chart with SQL totals. It also counts the closed trades whose stored `return_percent` is not the price return.

## Home

- **Today** = the realized results of the exits of today, partial exits included, plus the floating result of every open trade with a price. Broker adjustments are not in it. The figure names the trades that it leaves out. The floating part has the limits of the broker price: for Exness, JotTrade calculates it from the last one-minute price, without swap and commission.
- **Result line** = the running sum of the daily result of the scope, from zero. Without a trade filter it includes broker adjustments, as Net P&L does. Its last point equals Net P&L.
- **In R** = the running sum of the R of the closed trades with an original stop, on the day of the exit. Trades without one are counted beside it.
- **Deepest drop** = the largest fall of the running result from its highest point in the scope, never below zero. It uses the result at the end of each day. Without a trade filter it equals Max drawdown, and its detail shows the largest percent with the same rule. With a filter, it is the drop of the matching trades, and Max drawdown on Insights stays the whole account.
- **At risk** beside "Open" = the current risk to the stop of the open trades. A trade without a stop or a rate counts as unknown, not as zero.

## Prop challenge limits

The code is in `src/lib/prop-limits.ts` (issue #143) and `src/lib/overall-limit.ts` (issue #249). An account has them when one of its three amounts is filled.

- **Overall room** = overall loss limit + the realized results of all closed trades and partial exits of the account, whatever their exit time is, − how far the limit moved up. So a balance without other cash flows agrees with it. Deposits, withdrawals, broker adjustments and floating results are not in it. `overallRoom` is the one function for Home, "All accounts", Log trade, the suggested size and the AI tools.
- **Fixed limit** (the default): it never moves, so the last part is zero.
- **Limit that moves up**: the lowest balance allowed = the highest balance at the end of a trading day − the limit. It starts at the starting balance − the limit, and it never moves down. "Balance" here is the starting balance + the realized results.
  - It stops where the trader chose: at the starting balance, at another balance, or never.
  - A day counts when it is over. Today moves the limit tomorrow. The balance within a day does not count.
  - The day is the trading day of the account (its time zone and the end of its day), not the day of an old version of the rules. Each exit counts on its own day, so a partial exit does too. An account without a time zone gets the one of the device when this limit is saved.
  - Nothing is stored. Each read works the day ends out again from all trades, so a late import, a correction, a deleted trade or another end of the day gives the limit as if it had always been so.
  - Example: a start of $50,000, a limit of $2,000, and day ends of $51,000 and $50,400. The lowest balance allowed is $49,000, and the room is $1,400. A fixed limit leaves $2,400.
  - A firm that follows open profit during the day can be stricter. JotTrade does not have the highest open profit of each moment, and the screen says so.
- **Only now**: the room says what is left now. An account that was at its limit on an earlier day and has room again shows that room, for both kinds of limit.
- **Reached**: the room is zero or less. No room is shown then, not for the day either.
- **Missing input**: without the starting balance or the overall limit, the text names the field. When a closed trade has no result, the room is unknown, and so is the lowest balance allowed.
- **After a trade** (Log trade) = the room minus the risk of the new trade minus the current risk to the stop of all open trades. For a trade logged as closed, it is the room with that trade saved: its net P&L counts, and an exit on an earlier day can also move the limit up.
- **Profit target**: what is left = the target minus the same realized results.
- The room is a calculation from the journal. JotTrade cannot stop orders or guarantee prop-firm compliance, and the screen says so.

## Test of a prop challenge

"Test a prop challenge" (issue #243) uses the limits above on past days. The code is in `src/lib/challenge-test.ts`. It calls `roomLeft`, `limitRise`, `riseCap`, `dailyLossLimit` and `lossOfDay`, which Home also uses, so the same exits reach the same limit on both pages.

- **Trading day** = a day on which a trade or a part of one closed, in the time zone and with the end of the day of the account. Other days are not in the test. Today is not in it, because it is not over.
- **Start** = one on each trading day of the choice, from the starting balance. It goes forward exit by exit, and it ends at the first of these:
  - **Overall limit**: the room is zero or less. Each start works out its own limit that moves.
  - **Daily limit**: the loss of the day is as large as the limit, or larger. A limit in percent uses the balance of this start before the day.
  - **Target**: the result is as large as the target, or larger, and the start has the fewest trading days. An early target waits, and the balance must still be there on that day.
  - **Not known**: a closed trade has no result.
  - **Not finished**: the days stop first. It is not a target and not a limit.
- **Both on one day**: the exit that came first counts. Exits at the same time count together. When one exit reaches a limit and the balance is still at the target, the limit counts.
- **What counts**: results after fees. Deposits, withdrawals and adjustments do not count, as in the overall room. All amounts are in the currency of the account.
- **Few days**: under 20 trading days there is no count. 20 is a convention, not a statistical test.
- **Usual time** = the median number of trading days of the starts that reached the target.
- Starts share the same days, so they are not separate tests. The page gives a count, and never a percent or a chance.

## Rule compliance

The sentence under "Today" on Home and the Rules page of Insights check the trades of the active account against its risk and discipline rules (issue #19). The code is in `src/lib/risk-rule-compliance.ts` and `src/lib/rule-today.ts`. It reuses the rule functions of the entry check (`src/lib/risk-rule-evaluation.ts`).

- **Version.** Each event uses the version in effect at that time: the latest version with `effective_from` at or before the event. A version is effective from the start of its save minute, because entry dates have minute precision. An event before the first version is not checked (no backfill). A rule edit does not change old events. A trade edit or a risk correction changes the result, because the check reads the current trade.
- **Day.** A day ends at the hour and in the timezone saved with the version. The browser timezone does not change it.
- **A new end of the day** (issue #145) saves the next version of the rules in the same transaction, with the same limits and the new day. Without rules there is no version. Old versions keep their day, so old checks do not change. The last day of the old version stops at the change, so a later trade counts only for the new version. On the day of the change, the two versions can both have a check for the same date, each with its own hours. A change of the timezone alone, with midnight before and after, makes no version: the rules page asks for a save, as before.
- **Per trade.** The required stop, risk per trade (amount and %), cooldown, adds to a losing trade and open positions are checked at the entry time of each trade in the period.
  - Required stop (part of #216): a trade is Kept when it has a stop at entry (`initial_stop_price`), also when its risk is not known. It is Broken only when JotTrade asked for the stop and the trader left it out: the plan comes from "Log trade", the size calculator or the command palette. A synced or imported trade without a stop is Not known, because the broker or the file does not say if a stop existed. A plan that the trader added later to such a trade, without a stop, is also Not known. A stop that the trader sets after the entry does not count. A correction of the original plan does.
  - No adds to a losing trade (part of #216): the definition is "Added to a losing trade" above, from `losingAdds`. It compares the entry with the average entry of what is still open. It never reads the price now, so the check before the save needs only the entry price. `src/lib/position-rules.ts` has both position rules.
    - Each entry of a position is checked with the rules of its own time. A later add thus counts on its own day, also when the trader turned the rule on after the first entry. An add from before the rule does not count.
    - The stored check reads only the first entry. "Checked again today" and Insights also read the later entries. A trade from before the first version of the rules has no check on its page. Insights still counts a later add to it.
  - Open positions per symbol (part of #216): the trades of the symbol and side that were open at the first entry of the trade, with the trade itself. It is Broken above the limit. A trade that closed at the moment of the entry is not open. Trades with the same entry time count in the order of their id. A pending order and a trade in the bin do not count.
    - A position with several entries is one position. Two rows of one position after a partial close are also one: they have the same position number (a sync, or a file of a platform), or else the same open time and price.
    - Not known: an earlier trade closed at an unknown time, and it decides the answer.
  - Both rules read one account, and count synced and imported trades like manual ones. They read the symbol as Log trade does, so EURUSDm and EURUSD are one symbol. "Added to a losing trade" on the trade page and in Habits needs the same text for the symbol.
  - An older trade is checked only against what was open at its entry. A trade from before the rules is not checked, but it counts while it is open.
- **Per day.** Daily loss and trades per day are checked once for each day with an event in the period. The latest event of the day selects the version.
  - Daily loss: the realized net loss of the closed trades that day, by exit time. Open trades and cash-flow adjustments are not included ("Realized only"). A % limit uses the day-start balance: deposits, withdrawals, adjustments and realized P&L before the start of the day, as the account balance. The day is Violated when the loss reaches the limit. The sources are the closed trades of the day.
  - Trades per day: every trade entered that day, open or closed, also trades entered before the version started. The sources are the trades after the limit. A partial close that imports as two rows counts as two trades.
- **Unknown.** Missing data gives Unknown, never Pass: no stop, no FX rate, no balance for a %, a plan in another currency, a closed trade with no P&L, or a day-start balance that is not positive. Unknown has its own count. It is not in the pass count.
- **Today.** "Left before your daily limit" is the limit minus the realized loss of today. Open trades do not change it. "Left today" for trades is the limit minus the trades entered today. "Resting until" is the end of the wait after the last losing trades in a row. A losing trade is one with a net loss here, also inside the breakeven range of the account.
- **Filters.** Compliance reads only the account and the period. A trade attribute filter does not change it.
- **Meaning.** Pass means "inside your rule with the data in the journal". It does not mean broker or prop-firm compliance. Do not read compliance as a profit claim.

"Days that kept every rule" (Insights, `src/lib/rule-insights.ts`) takes the worst result of all checks of a day: a violation, else an unknown check, else a pass. A day with an unknown check never counts as kept. "Kept" of a rule is pass ÷ (pass + violated); the unknown checks are named beside it. "Those trades" is the net P&L of the closed trades behind the violations of the rule, each trade once.

## Positions and fills

A position is one trading idea with one or more fills (issue #17). The code is in `src/lib/position.ts`.

- **Order.** Fills replay by fill time. Fills with the same time keep their input order.
- **Average entry.** Weighted average cost (WAC). Each entry fill sets average entry = (average entry × open quantity + price × quantity) ÷ new open quantity. An exit does not change the average entry.
- **Realized P&L of an exit.** `calculateManualPnl` with the average entry as the entry price, the exit quantity, the exit FX of that fill and the fees of that exit. It uses the same formula, contract size and exit FX rules as a single-fill trade.
- **Fees.** Each fill has its own fee in the account currency. An exit fee goes to that exit. Entry fees go to the exits by the closed quantity: allocated = unallocated entry fees × exit quantity ÷ open quantity before the exit. The full close takes all remaining entry fees. After each fill, realized P&L plus the unallocated entry fees of the open remainder is the cash result.
- **Rounding.** The realized P&L of each exit is rounded to cents once. Position net P&L is the sum of the rounded exits. Quantities are rounded to 8 decimal places after each fill, so 0.1 + 0.2 lots close with a 0.3 lot exit.
- **Totals.** Entry price = WAC of all entries. Quantity = total entered. Fees = sum of all fill fees. While the position is open, exit price, exit time, net P&L and price return are empty and the status is `OPEN`. At the full close, exit price = quantity-weighted exit price, exit time = time of the last fill, and price return uses these two prices.
- **Legacy equality.** One entry and one exit give the same net P&L and price return as `calculateManualPnl` with the sum of the two fees.
- **Rejected fills.** The replay stops at the first invalid fill and returns its error:
  - `INVALID_QUANTITY`, `INVALID_PRICE`: the value is not a positive number. `INVALID_FEE`: the fee is negative.
  - `EXIT_BEFORE_ENTRY`: the first fill is an exit.
  - `OVER_CLOSE`: the exit is larger than the open quantity at its time. An earlier fill time can cause it.
  - `REOPEN`: a fill comes after the full close. A reversal is a close plus a new position.
- **R.** Realized R uses the initial risk of the first-entry plan. A scale-in does not change it.
- **Exit day (cash view).** Balance, the equity curve, day P&L, total P&L, the calendar and the daily loss rule count each exit fill on its own exit time (`TradeRecord.realizations`, `cashRealizations` in `src/lib/analytics.ts`). The last exit of a closed position takes the rounding rest, so the exits add up to its net P&L (`toRealizations`). The partial exits of an open position count here too.
- **Final close (position view).** Trade count, wins, losses, win rate, profit factor, payoff, R and hold time count one result per position at the final close. An open position is not in them.
- **What differs.** On a day with only a partial exit, the calendar shows P&L but no trade ("1 partial exit"). Under a period filter, total P&L counts only the exits in the period, while the closed count and the journal closed summary use the full net P&L of positions that closed in it. A trade without fills (`execution_count = 0`) gives the same output as before.
- **Reviews.** A position with fills is in the daily or weekly review of each period that has one of its fills. The review P&L counts the exits in the period, with the same rounding rest as the cash view. The closed count, win rate and payoff count the position once, in the period of its final exit. A trade without fills keeps the day rule: closed trades by exit, other trades by entry.
- **Grouped broker rows.** The user can group imported closed rows of one account, symbol and side into one position (`src/lib/position-grouping.ts`). Each row becomes one entry fill and one exit fill. The exit fill keeps the net P&L that the broker reported for the row, so the position net P&L is the sum of the broker net P&L; it is not calculated again from prices. The rows stay unchanged as legs and leave all statistics. Grouping does not change the account total or any day total. It lowers the trade count and changes win rate and payoff, because the rows count as one idea. The app suggests a group only for rows with the same open time and open price, and never groups without a click.
- **Reconcile.** `scripts/reconcile-metrics.ts` checks that each position with fills has `execution_count` fill rows and that its exit P&L adds up to the stored net P&L to the cent (null while open). It prints "N of M positions with fills match their stored totals".

## Candles around a trade

The code is in `src/lib/candle-facts.ts` and `src/lib/trade-candles.ts` (issue #144). These facts only describe a trade. No total, review, export or rule reads them. A fact that the candles do not prove is not shown.

- **Source.** The broker that made the trade, for the same instrument. JotTrade never fills a gap and never draws a price that the broker did not send.
- **Price of a candle.**
  - Exness has separate bid and ask candles. A long closes at the bid and a short closes at the ask, so JotTrade reads the bid for a long and the ask for a short. The exit, the stop and the target are on the same price as the candles. The entry is on the other price, so its dot can lie outside the candle by the spread.
  - Binance has the last traded price.
- **Candle size.** The smallest size that covers the trade with at most 48 candles, from 1 minute to 1 week. Exness keeps small candles for a limited time (1 and 3 minutes: 1 year, 5 minutes: 2 years, 15 and 30 minutes: 3 years), so an older trade gets the smallest size that is still there. The chart starts 16 candles before the entry and ends 24 candles after the exit. A trade that is longer than 160 weeks has no candles.
- **First and last candle.** The candle of the first entry and the candle of the last exit also hold prices from outside the trade.
  - *Certain* prices: the exit fills, and the candles that lie completely between the first entry and the last exit.
  - *Possible* prices: these and the first and the last candle.
  - A fill time on the edge of a candle can have lost its seconds, so the candle that starts there counts as possible only.
- **Best and worst price while in.** The highest and the lowest price for a long, and the opposite for a short. Each shows only when the certain and the possible value are equal. For an open trade the text says until when.
- **Kept of the move** = (average exit − average entry) ÷ (best price − average entry), in the direction of the trade, rounded down. Only for a closed trade with a gain in price.
  - The certain and the possible best price give two values. When they are equal, the sentence has one number. When they differ by 10 points or less, the sentence says "at least" with the lower one. Otherwise there is no sentence.
  - It is not "planned R kept": it compares with the best price that the market gave, not with the target. Fees are not in it.
  - With several entries there is no sentence when the best price came before the last entry, because the average entry did not exist at that time.
- **Never in profit.** No possible price was better than the average entry. Only for a closed trade.
- **Target after the exit.** The price reached the target line of the trade in a candle that started after the last exit. The sentence gives the time from the exit to the end of that candle, so it says "within". It does not show when:
  - an exit or a certain price already reached the target;
  - the last exit was at the stop or the moved stop, or past it (a stop can fill at a worse price);
  - the price reached one of these stops first, or in the same candle, because the trade would have closed there;
  - the target comes later than the 24 candles after the exit.
- **Checks before any sentence.** Each fill must have a candle. Each exit must lie in its candle, or outside it by at most the height of the candle. The average entry and exit of the journal must lie between the prices of the fills. Without this the broker and the journal do not agree, and there are no facts.
- **Ledger check.** When the ledger of the connection has deals for an Exness trade, each fill must be one of them, with the same price and a time less than one minute away. The chart uses the time of the broker, because the edit form has no seconds. A trade that the trader edited has no candles. A Binance position whose first fills are not in the ledger has none either.
- **Price check.** The ledger does not have a trade that is older than the connection, or that is from another account. Then each fill must lie in the candles around its time (the candle and the one on each side), or outside them by at most their height. Without this there are no candles. The prices can come from another Exness account type, so they can differ from the trade by the spread.
- **Gaps.** A gap stays empty on the chart, and the text names the longest one. Binance futures never close, so a gap there is missing data and there are no facts. Exness instruments close at the weekend and have minutes without a price, so a gap there is normal. Exness does not document how it marks a gap.
- **Open trade.** The last candle is not finished. The chart says until when its prices are, and reads them again after 1 to 15 minutes.

## Reviews and the trading day

- A daily or a weekly review keeps the timezone and the end of the day in `timezone_snapshot` and `day_ends_at_snapshot`.
- **A finished review** keeps them after the setting changes, also when it is opened again. Its trades and results do not move.
- **A draft that was never finished** follows the new day when the old or the new day does not end at midnight. It keeps its date, its text and its answer to the last promise. The page says what changed, links to the days that have its other trades, and can copy the text. The new day is saved when the review is finished.
- **The list** has a row for each review, also for a draft whose day did not start yet after a change.
