import { groupBy } from "./group-by";
import { isPlatformSource, isSyncSource } from "./import-record";
import { resolveInstrumentSpec } from "./instruments";
import { type AddTrade, openTimeOf, savedFills } from "./losing-add";
import { TradeStatus } from "./trade";
import type { TradeCaptureValues } from "./trade-capture";

/** A trade as the rules about open positions read it. */
export type PositionTrade = AddTrade & {
	/** A file or a sync made it. */
	imported: boolean;
	brokerSource: string | null;
	brokerTicket: string | null;
};

/** After every saved trade, because a new trade comes last in its minute. */
const NEW_ID = Number.MAX_SAFE_INTEGER;

/** A trade that is not saved yet, at its entry. */
export const newPosition = ({
	symbol,
	side,
	entryDate,
	entryPrice,
	quantity,
	status = TradeStatus.Open,
}: Pick<
	TradeCaptureValues,
	"symbol" | "side" | "entryDate" | "entryPrice" | "quantity" | "status"
>): PositionTrade => ({
	id: NEW_ID,
	portfolioId: 0,
	symbol,
	side,
	status,
	fills: savedFills({
		status: TradeStatus.Open,
		entryDate: new Date(entryDate),
		exitDate: null,
		entryPrice,
		quantity,
	}),
	isTyped: true,
	imported: false,
	brokerSource: null,
	brokerTicket: null,
});

/** One account, with the name that Log trade uses for a symbol: EURUSDm is EURUSD. */
export const asOneBook = (trades: PositionTrade[]): PositionTrade[] =>
	trades.map((trade) => ({
		...trade,
		portfolioId: 0,
		symbol: resolveInstrumentSpec(trade.symbol).symbol || trade.symbol,
	}));

/** What was open at a moment, with the fills until then. An exit at that moment comes first. */
export const positionsAt = (trades: PositionTrade[], moment: Date) =>
	trades.flatMap((trade) => {
		const fills = trade.fills.filter(({ at }) => !at || at <= moment);
		const { from, to } = openTimeOf({ ...trade, fills });
		return from && !to ? [{ ...trade, fills }] : [];
	});

/**
 * Equal keys are one position. After a partial close, a broker can report one
 * position as two rows, with one number, or else with one open time and price.
 */
function positionKey(trade: PositionTrade, openedAt: Date) {
	const { id, imported, brokerSource, brokerTicket, fills } = trade;
	const isNumbered =
		isSyncSource(brokerSource) || isPlatformSource(brokerSource);
	if (isNumbered && brokerTicket) return `${brokerSource}:${brokerTicket}`;
	const price = fills.find(({ at }) => at === openedAt)?.price;
	return imported && price ? `${openedAt.getTime()}:${price}` : `trade:${id}`;
}

/** `possible` also counts each earlier trade whose close time nobody knows. */
export type OpenCount = { openedAt: Date; known: number; possible: number };

/** For each trade, the open positions of its symbol and side at its first entry, with the trade itself. */
export function openPositionCounts(
	trades: PositionTrade[],
): Map<number, OpenCount> {
	const counts = new Map<number, OpenCount>();
	const opened = trades
		.filter(({ status }) => status !== TradeStatus.Pending)
		.flatMap((trade) => {
			const { from, to, hasUnknownExit } = openTimeOf(trade);
			if (!from) return [];
			const key = positionKey(trade, from);
			return [{ trade, from, to, hasUnknownExit, key }];
		})
		.sort(
			(a, b) => a.from.getTime() - b.from.getTime() || a.trade.id - b.trade.id,
		);
	const books = groupBy(opened, ({ trade }) =>
		JSON.stringify([trade.portfolioId, trade.symbol, trade.side]),
	);
	for (const book of books.values()) {
		let open: typeof book = [];
		for (const item of book) {
			open = open.filter(({ to }) => !to || to > item.from);
			open.push(item);
			const known = new Set(
				open.flatMap(({ key, hasUnknownExit }) =>
					hasUnknownExit && key !== item.key ? [] : [key],
				),
			);
			const possible = new Set(open.map(({ key }) => key));
			counts.set(item.trade.id, {
				openedAt: item.from,
				known: known.size,
				possible: possible.size,
			});
		}
	}
	return counts;
}
