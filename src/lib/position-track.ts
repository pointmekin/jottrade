import { TradeSide } from "./trade";
import { knownPrices } from "./trade-story";

type TrackTrade = Parameters<typeof knownPrices>[0];

export type PositionTrack = {
	/** Places from 0 (the stop side) to 1 (the target side), for Long and Short. */
	entry: number;
	now: number | null;
	stop: number | null;
	target: number | null;
	/** The move from the entry in the risk of the original stop. Null without a stop or a price. */
	r: number | null;
};

/** Null when the journal knows one price only: there is nothing to draw it against. */
export function positionTrack(
	trade: TrackTrade,
	price: string | null,
): PositionTrack | null {
	const { entry, stop: initialStop, movedStop, target } = knownPrices(trade);
	if (!entry) return null;
	const direction = trade.side === TradeSide.Long ? 1 : -1;
	const now = price === null ? null : Number(price) * direction;
	const start = entry.price * direction;
	const stop = (movedStop ?? initialStop)?.price;
	const stopAt = stop === undefined ? null : stop * direction;
	const targetAt = target ? target.price * direction : null;
	const all = [start, now, stopAt, targetAt].filter((at) => at !== null);
	const low = Math.min(...all);
	const range = Math.max(...all) - low;
	if (range === 0) return null;
	const place = (at: number) => (at - low) / range;
	const risk = initialStop ? start - initialStop.price * direction : 0;
	return {
		entry: place(start),
		now: now === null ? null : place(now),
		stop: stopAt === null ? null : place(stopAt),
		target: targetAt === null ? null : place(targetAt),
		r: now !== null && risk > 0 ? (now - start) / risk : null,
	};
}
