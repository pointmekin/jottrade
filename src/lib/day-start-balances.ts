import { cashRealizations, realizedAt } from "./analytics";
import { roundCents } from "./currency";
import type { Realization } from "./position";
import type { RuleHistory } from "./risk-rule-evaluation";
import { TradeStatus } from "./trade";

/** The total of the amounts before an instant. It sorts and adds the amounts once. */
function totalsBefore(items: Realization[]) {
	const sorted = items
		.map(({ at, amount }) => ({
			time: at.getTime(),
			amount: Number.isFinite(amount) ? amount : 0,
		}))
		.sort((a, b) => a.time - b.time);
	const totals = [0];
	for (const { amount } of sorted)
		totals.push(totals[totals.length - 1] + amount);
	return (limit: number) => {
		let low = 0;
		let high = sorted.length;
		while (low < high) {
			const middle = Math.floor((low + high) / 2);
			if (sorted[middle].time < limit) low = middle + 1;
			else high = middle;
		}
		return totals[low];
	};
}

/** `dayStartBalance` for many days: it reads the trades and the cash flows once, not once per day. */
export function dayStartBalances({
	trades,
	cashFlows,
}: Pick<RuleHistory, "trades" | "cashFlows">) {
	const flowsBefore = totalsBefore(
		cashFlows.map(({ occurredAt, amount }) => ({ at: occurredAt, amount })),
	);
	const pnlBefore = totalsBefore(
		trades.flatMap((trade) =>
			cashRealizations({ ...trade, netPnl: trade.netPnl ?? 0 }),
		),
	);
	const firstMissing = trades
		.filter(
			(trade) => trade.status === TradeStatus.Closed && trade.netPnl === null,
		)
		.reduce(
			(first, trade) => Math.min(first, realizedAt(trade).getTime()),
			Infinity,
		);
	return (dayStart: Date) => {
		const limit = dayStart.getTime();
		if (firstMissing < limit) return null;
		return roundCents(flowsBefore(limit) + pnlBefore(limit));
	};
}
