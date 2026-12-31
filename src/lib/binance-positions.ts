import Decimal from "decimal.js";
import {
	type BinanceDeal,
	BinanceDealType,
	type BinancePosition,
	isFunding,
	marketKey,
	money,
	signedVolume,
} from "./binance-ledger";
import type { StoredDeal } from "./broker-ledger";
import { ExecutionKind, type PositionFill } from "./position";

type Fill = StoredDeal<BinanceDeal>;
type Side = { quantity: Decimal; value: Decimal };

/** One position, from its first trade until it is flat. */
export type Episode = {
	/** Binance has no position ID, so the first trade names the position. */
	ticket: string;
	market: string;
	symbol: string;
	isLong: boolean;
	/** Null when the position is older than the ledger. */
	openedAt: string | null;
	isFromStart: boolean;
	entry: Side;
	exit: Side;
	realized: Decimal;
	lastFill: Fill | null;
	closedBy: Fill | null;
};

/** The positions that one trade changed. A trade that reverses a position closes one and opens another. */
type FillEffect = {
	fill: Fill;
	closes?: Episode;
	opens?: Episode;
	openedQuantity: Decimal;
};

export type SymbolReplay = {
	markets: Episode[][];
	fills: Map<string | null, FillEffect>;
	/** The size that the trades add up to, for each market. */
	amounts: Map<string, Decimal>;
};

export type Portion = { episode: Episode; deal: BinanceDeal; amount: Decimal };

const FEE_DECIMALS = 8;

const byTradeOrder = (a: BinanceDeal, b: BinanceDeal) =>
	Date.parse(a.time) - Date.parse(b.time) ||
	new Decimal(a.tradeId ?? 0).cmp(b.tradeId ?? 0);

const addTo = (side: Side, quantity: Decimal, fill: BinanceDeal) => {
	side.quantity = side.quantity.plus(quantity);
	side.value = side.value.plus(quantity.times(fill.price ?? 0));
};

function newEpisode(
	deal: BinanceDeal,
	values: Pick<Episode, "ticket" | "isLong" | "openedAt" | "isFromStart">,
): Episode {
	const empty = () => ({ quantity: new Decimal(0), value: new Decimal(0) });
	return {
		...values,
		market: marketKey(deal),
		symbol: deal.symbol ?? "",
		entry: empty(),
		exit: empty(),
		realized: new Decimal(0),
		lastFill: null,
		closedBy: null,
	};
}

/** Follows one market, trade by trade. */
class MarketReplay {
	readonly episodes: Episode[] = [];
	readonly effects: FillEffect[] = [];
	amount: Decimal;
	private current: Episode | undefined;

	constructor(start: Fill | undefined) {
		this.amount = money(start?.volume ?? null);
		if (start)
			this.begin(start, {
				ticket: start.dealId,
				isLong: this.amount.gt(0),
				openedAt: null,
				isFromStart: true,
			});
	}

	private begin(deal: Fill, values: Parameters<typeof newEpisode>[1]) {
		const episode = newEpisode(deal, values);
		this.current = episode;
		this.episodes.push(episode);
		return episode;
	}

	private reduce(episode: Episode, fill: Fill, quantity: Decimal) {
		addTo(episode.exit, quantity, fill);
		episode.realized = episode.realized.plus(fill.profit);
		episode.lastFill = fill;
		if (!quantity.eq(this.amount.abs())) return;
		episode.closedBy = fill;
		this.current = undefined;
	}

	private increase(fill: Fill, quantity: Decimal) {
		const episode =
			this.current ??
			this.begin(fill, {
				ticket: `${fill.symbol}-${fill.tradeId}`,
				isLong: signedVolume(fill).gt(0),
				openedAt: fill.time,
				isFromStart: false,
			});
		addTo(episode.entry, quantity, fill);
		episode.lastFill = fill;
		return episode;
	}

	add(fill: Fill) {
		const signed = signedVolume(fill);
		const closes =
			this.current && signed.gt(0) !== this.current.isLong
				? this.current
				: undefined;
		const closed = closes
			? Decimal.min(signed.abs(), this.amount.abs())
			: new Decimal(0);
		if (closes) this.reduce(closes, fill, closed);
		const openedQuantity = signed.abs().minus(closed);
		const opens = openedQuantity.gt(0)
			? this.increase(fill, openedQuantity)
			: undefined;
		this.amount = this.amount.plus(signed);
		this.effects.push({ fill, closes, opens, openedQuantity });
	}
}

/** Rebuilds the positions of one symbol from its trades. */
export function replaySymbol(deals: Fill[]): SymbolReplay {
	const markets = new Map<string, { start?: Fill; fills: Fill[] }>();
	for (const deal of deals) {
		if (
			deal.type !== BinanceDealType.Fill &&
			deal.type !== BinanceDealType.Start
		)
			continue;
		const key = marketKey(deal);
		const market = markets.get(key) ?? { fills: [] };
		if (deal.type === BinanceDealType.Start) market.start = deal;
		else market.fills.push(deal);
		markets.set(key, market);
	}
	const replay: SymbolReplay = {
		markets: [],
		fills: new Map(),
		amounts: new Map(),
	};
	for (const [key, { start, fills }] of markets) {
		const market = new MarketReplay(start);
		for (const fill of fills.sort(byTradeOrder)) market.add(fill);
		replay.markets.push(market.episodes);
		replay.amounts.set(key, market.amount);
		for (const effect of market.effects)
			replay.fills.set(effect.fill.tradeId, effect);
	}
	return replay;
}

/**
 * The separate entries and exits of each position, by its ticket. The journal
 * keeps only their averages. A position that is older than the ledger is left
 * out, because its first entries are not known.
 */
export function episodeFills({
	fills,
}: SymbolReplay): Map<string, PositionFill[]> {
	const byTicket = new Map<string, PositionFill[]>();
	const add = (
		{ ticket, isFromStart }: Episode,
		kind: ExecutionKind,
		fill: Fill,
		quantity: Decimal,
	) => {
		if (isFromStart) return;
		const known = byTicket.get(ticket) ?? [];
		byTicket.set(ticket, known);
		known.push({
			kind,
			executedAt: new Date(fill.time),
			price: fill.price ?? "",
			quantity: quantity.toFixed(),
		});
	};
	for (const { fill, closes, opens, openedQuantity } of fills.values()) {
		const closed = money(fill.volume).minus(openedQuantity);
		if (closes) add(closes, ExecutionKind.Exit, fill, closed);
		if (opens) add(opens, ExecutionKind.Entry, fill, openedQuantity);
	}
	return byTicket;
}

const wasOpenAt = (episode: Episode, time: number) =>
	(!episode.openedAt || Date.parse(episode.openedAt) <= time) &&
	(!episode.closedBy || Date.parse(episode.closedBy.time) >= time);

function fundingPortions(
	{ markets }: SymbolReplay,
	deal: BinanceDeal,
): Portion[] {
	const time = Date.parse(deal.time);
	const open = markets.flat().filter((episode) => wasOpenAt(episode, time));
	// Binance does not say which side of a hedge paid, so that funding is an account entry.
	return open.length === 1
		? [{ episode: open[0], deal, amount: money(deal.profit) }]
		: [];
}

/** The positions that an income record belongs to. Empty when it belongs to the account. */
export function portionsOf(replay: SymbolReplay, deal: BinanceDeal): Portion[] {
	if (isFunding(deal)) return fundingPortions(replay, deal);
	const effect = replay.fills.get(deal.tradeId);
	if (!effect) return [];
	const { fill, closes, opens, openedQuantity } = effect;
	const amount = money(deal.profit);
	if (closes && opens && deal.type === BinanceDealType.Commission) {
		const share = amount
			.times(openedQuantity)
			.div(fill.volume ?? 1)
			.toDecimalPlaces(FEE_DECIMALS);
		return [
			{ episode: closes, deal, amount: amount.minus(share) },
			{ episode: opens, deal, amount: share },
		];
	}
	const episode = closes ?? opens;
	return episode ? [{ episode, deal, amount }] : [];
}

/**
 * The size that each position had before the ledger starts: what Binance
 * reports now, minus every trade since. Only the first sync can know it.
 */
export function startingDeals(
	deals: BinanceDeal[],
	positions: BinancePosition[],
	time: string,
	ticketOf: (symbol: string, positionSide: string, isLong: boolean) => string,
): BinanceDeal[] {
	const starts = new Map(
		positions.map((item) => [
			marketKey(item),
			{ ...item, amount: money(item.amount) },
		]),
	);
	for (const deal of deals) {
		if (deal.type !== BinanceDealType.Fill) continue;
		const key = marketKey(deal);
		const current = starts.get(key)?.amount ?? new Decimal(0);
		starts.set(key, {
			symbol: deal.symbol ?? "",
			positionSide: deal.positionSide ?? "",
			entryPrice: "",
			amount: current.minus(signedVolume(deal)),
		});
	}
	return [...starts.values()].flatMap(({ symbol, positionSide, amount }) =>
		amount.isZero()
			? []
			: [
					{
						dealId: ticketOf(symbol, positionSide, amount.gt(0)),
						positionId: symbol,
						type: BinanceDealType.Start,
						time,
						direction: null,
						symbol,
						volume: amount.toFixed(),
						price: null,
						profit: "0",
						commission: null,
						stopLoss: null,
						takeProfit: null,
						closeReason: null,
						positionSide,
						tradeId: null,
						isOutsideBalance: false,
					},
				],
	);
}
