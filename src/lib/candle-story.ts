import { ExecutionKind } from "./position";
import type { Moment } from "./price-chart";
import { type Trade, TradeStatus } from "./trade";
import type { Candle, TradeCandles } from "./trade-candles";
import { PriceLevelKind, priceLevels } from "./trade-story";

/** One dot for each kind of fill in a candle. More would lie on top of each other. */
function momentsOf({ fills, size }: TradeCandles): Moment[] {
	const moments = new Map<string, Moment>();
	for (const fill of fills) {
		const at = new Date(fill.at);
		const key = `${fill.kind}:${Math.floor(at.getTime() / size)}`;
		if (!moments.has(key))
			moments.set(key, {
				kind:
					fill.kind === ExecutionKind.Entry
						? PriceLevelKind.Entry
						: PriceLevelKind.Exit,
				at,
				price: Number(fill.price),
			});
	}
	return [...moments.values()];
}

/** What both charts draw on the candles: the levels, the fills and the time that the trade was open. */
export function candleStory(
	trade: Trade,
	chart: TradeCandles,
	now?: { price: string | null; readAt: Date | string | null } | null,
) {
	const moments = momentsOf(chart);
	if (now?.price && now.readAt)
		moments.push({
			kind: PriceLevelKind.Now,
			at: new Date(now.readAt),
			price: Number(now.price),
		});
	const timesOf = (kind: ExecutionKind) =>
		chart.fills.flatMap((fill) =>
			fill.kind === kind ? [Date.parse(fill.at)] : [],
		);
	return {
		levels: priceLevels(trade, now?.price),
		moments,
		entryAt: Math.min(...timesOf(ExecutionKind.Entry)),
		exitAt:
			trade.status === TradeStatus.Open
				? null
				: Math.max(...timesOf(ExecutionKind.Exit)),
	};
}
export type CandleStory = ReturnType<typeof candleStory>;

/**
 * The place of a time on a chart that puts the candles side by side. Candle 2 reaches from 1.5 to
 * 2.5. A time in a gap without candles is at the end of the candle before it.
 */
export function placeOf(candles: Candle[], size: number, at: number) {
	const next = candles.findIndex(([start]) => start > at);
	const index = next < 0 ? candles.length - 1 : Math.max(0, next - 1);
	const share = (at - candles[index][0]) / size;
	return index + Math.min(1, Math.max(0, share)) - 0.5;
}
