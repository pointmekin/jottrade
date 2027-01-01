import { groupBy } from "./group-by";
import { ExecutionKind, type PositionFill, roundQuantity } from "./position";
import { type Trade, TradeSide, TradeStatus } from "./trade";

/** One entry or exit. A null is a fact that the journal does not have. */
export type AddFill = { price: number | null; quantity: number | null } & (
	| { kind: typeof ExecutionKind.Entry; at: Date }
	| { kind: typeof ExecutionKind.Exit; at: Date | null }
);

export type AddTrade = Pick<Trade, "id" | "symbol" | "side" | "status"> & {
	portfolioId: number;
	/** In the saved order. */
	fills: AddFill[];
	/** The trade can have more entries than `fills`, and its price is their average. */
	isAverage?: boolean;
	/** Typed by the trader, with minutes only. The saved order then says what came first in one minute. */
	isTyped?: boolean;
};

export const AddOutcome = {
	Added: "ADDED",
	NotAdded: "NOT_ADDED",
	Unknown: "UNKNOWN",
} as const;

export const AddGap = {
	OwnPrice: "OWN_PRICE",
	OwnEntries: "OWN_ENTRIES",
	EarlierFact: "EARLIER_FACT",
	EarlierExitTime: "EARLIER_EXIT_TIME",
} as const;

export type AddGap = (typeof AddGap)[keyof typeof AddGap];

type KnownEntry = { tradeId: number; at: Date; price: number };

export const ADD_GAP_TEXT: Record<AddGap, string> = {
	[AddGap.OwnPrice]: "this trade has no entry price",
	[AddGap.OwnEntries]:
		"the journal has only the average price of this position",
	[AddGap.EarlierFact]:
		"an entry that was still open has no known price or size",
	[AddGap.EarlierExitTime]: "an earlier trade has no known close time",
};

export type AddCheck =
	| { outcome: typeof AddOutcome.NotAdded }
	| { outcome: typeof AddOutcome.Unknown; gap: AddGap }
	| {
			outcome: typeof AddOutcome.Added;
			entry: KnownEntry;
			/** The first entry of what was still open. */
			earlier: KnownEntry;
			/** The average entry of what was still open. */
			average: number;
	  };

const positive = (value: string | null) =>
	value && Number(value) > 0 ? Number(value) : null;

export const toAddFill = ({
	kind,
	executedAt,
	price,
	quantity,
}: Pick<
	PositionFill,
	"kind" | "executedAt" | "price" | "quantity"
>): AddFill => ({
	kind,
	at: executedAt,
	price: positive(price),
	quantity: positive(quantity),
});

/** The one entry and the one exit of a trade without saved fills. */
export function savedFills({
	status,
	entryDate,
	exitDate,
	entryPrice,
	quantity,
}: Pick<
	Trade,
	"status" | "entryDate" | "exitDate" | "entryPrice" | "quantity"
>): AddFill[] {
	const size = positive(quantity);
	const entry = {
		kind: ExecutionKind.Entry,
		at: entryDate,
		price: positive(entryPrice),
		quantity: size,
	};
	if (status !== TradeStatus.Closed) return [entry];
	// An exit before the entry is a wrong time, so nobody knows when the trade closed.
	const closedAt = exitDate && exitDate >= entryDate ? exitDate : null;
	return [
		entry,
		{ kind: ExecutionKind.Exit, at: closedAt, price: null, quantity: size },
	];
}

/** What one trade still has open. */
type Lot = {
	quantity: number | null;
	average: number | null;
	first: { tradeId: number; at: Date; price: number | null };
	hasUnknownExit: boolean;
};

type FillEvent = { trade: AddTrade; fill: AddFill; at: Date; phase: number };

const Phase = { ExitBefore: 0, Entry: 1, ExitAfter: 2 } as const;

/**
 * At one moment, exits come first, so an entry at the exit of the trade before
 * is not an add. A trade that also entered at that moment keeps its own order.
 */
function eventsOf(trade: AddTrade): FillEvent[] {
	const enteredAt = new Set<number>();
	const phaseOf = (kind: ExecutionKind, at: Date) => {
		if (kind === ExecutionKind.Entry) {
			enteredAt.add(at.getTime());
			return Phase.Entry;
		}
		return enteredAt.has(at.getTime()) ? Phase.ExitAfter : Phase.ExitBefore;
	};
	return trade.fills.flatMap((fill): FillEvent[] =>
		fill.at
			? [{ trade, fill, at: fill.at, phase: phaseOf(fill.kind, fill.at) }]
			: [],
	);
}

function averageOf(lots: Lot[]): number | null {
	const [{ average }] = lots;
	if (lots.some((lot) => lot.average === null)) return null;
	if (lots.every((lot) => lot.average === average)) return average;
	let quantity = 0;
	let value = 0;
	for (const lot of lots) {
		if (lot.quantity === null || lot.average === null) return null;
		quantity += lot.quantity;
		value += lot.quantity * lot.average;
	}
	return value / quantity;
}

// An average is a binary float, so an equal price can differ in its last digits.
const SAME_PRICE = 1e-9;

function isWorse(side: TradeSide, price: number, average: number) {
	const below = side === TradeSide.Long ? average - price : price - average;
	return below > average * SAME_PRICE;
}

const unknown = (gap: AddGap): AddCheck => ({
	outcome: AddOutcome.Unknown,
	gap,
});

const NOT_ADDED: AddCheck = { outcome: AddOutcome.NotAdded };

/** One entry against everything that was open before its moment. */
function checkEntry({ trade, fill, at }: FillEvent, open: Lot[]): AddCheck {
	if (trade.isAverage) return unknown(AddGap.OwnEntries);
	if (open.length === 0) return NOT_ADDED;
	if (open.some((lot) => lot.hasUnknownExit))
		return unknown(AddGap.EarlierExitTime);
	const { price } = fill;
	if (price === null) return unknown(AddGap.OwnPrice);
	const average = averageOf(open);
	const [first] = open
		.map((lot) => lot.first)
		.sort((a, b) => a.at.getTime() - b.at.getTime());
	if (average === null || first.price === null)
		return unknown(AddGap.EarlierFact);
	if (!isWorse(trade.side, price, average)) return NOT_ADDED;
	return {
		outcome: AddOutcome.Added,
		entry: { tradeId: trade.id, at, price },
		earlier: { ...first, price: first.price },
		average,
	};
}

function enter(lot: Lot | undefined, { trade, fill, at }: FillEvent): Lot {
	const { price, quantity } = fill;
	const average = trade.isAverage ? null : price;
	if (!lot)
		return {
			quantity,
			average,
			first: { tradeId: trade.id, at, price },
			hasUnknownExit: trade.fills.some((item) => !item.at),
		};
	const added: Lot = { ...lot, quantity, average };
	return {
		...lot,
		average: averageOf([lot, added]),
		quantity:
			lot.quantity === null || quantity === null
				? null
				: roundQuantity(lot.quantity + quantity),
	};
}

/** What is left after an exit. An exit without a size closes everything. */
function leave(lot: Lot, { fill }: FillEvent): Lot | undefined {
	if (lot.quantity === null || fill.quantity === null) return undefined;
	const quantity = roundQuantity(lot.quantity - fill.quantity);
	return quantity > 0 ? { ...lot, quantity } : undefined;
}

/** The check of one entry, at its time. */
export type EntryCheck = { at: Date; check: AddCheck };

/** One add is enough. Without one, an unknown entry makes the trade unknown. */
export const deciding = (entries: EntryCheck[]): EntryCheck | undefined =>
	entries.find(({ check }) => check.outcome === AddOutcome.Added) ??
	entries.find(({ check }) => check.outcome === AddOutcome.Unknown) ??
	entries.at(0);

/** One moment: the lower id first. Typed fills keep their order; in a file, the entries come first. */
function bySavedOrder(a: FillEvent, b: FillEvent) {
	if (a.trade.id !== b.trade.id) return a.trade.id - b.trade.id;
	return a.trade.isTyped ? 0 : a.phase - b.phase;
}

/** The trades of one account, symbol and side. */
function checkBook(trades: AddTrade[]): Map<number, EntryCheck[]> {
	const checks = new Map<number, EntryCheck[]>(
		trades.map(({ id }) => [id, []]),
	);
	const lots = new Map<number, Lot>();
	const moments = groupBy(trades.flatMap(eventsOf), ({ at }) => at.getTime());
	const applyExit = (event: FillEvent) => {
		const lot = lots.get(event.trade.id);
		const left = lot && leave(lot, event);
		if (left) lots.set(event.trade.id, left);
		else lots.delete(event.trade.id);
	};
	for (const time of [...moments.keys()].sort((a, b) => a - b)) {
		const events = moments.get(time) ?? [];
		for (const event of events)
			if (event.phase === Phase.ExitBefore) applyExit(event);
		const before = [...lots.values()];
		const later = events.filter(({ phase }) => phase !== Phase.ExitBefore);
		for (const event of later.sort(bySavedOrder)) {
			if (event.phase === Phase.ExitAfter) {
				applyExit(event);
				continue;
			}
			const { id, isTyped } = event.trade;
			const check = checkEntry(event, isTyped ? [...lots.values()] : before);
			checks.get(id)?.push({ at: event.at, check });
			lots.set(id, enter(lots.get(id), event));
		}
	}
	return checks;
}

/** When a trade had something open. A null end is still open, or a close that nobody knows. */
export function openTimeOf(trade: AddTrade) {
	let lot: Lot | undefined;
	let from: Date | null = null;
	let to: Date | null = null;
	const events = eventsOf(trade).sort(
		(a, b) => a.at.getTime() - b.at.getTime(),
	);
	for (const event of events) {
		if (event.fill.kind === ExecutionKind.Entry) {
			from ??= event.at;
			lot = enter(lot, event);
		} else if (lot) lot = leave(lot, event);
		to = lot ? null : event.at;
	}
	return { from, to, hasUnknownExit: lot?.hasUnknownExit ?? false };
}

/** The check of each entry, in the order of time. */
export function entryChecks(trades: AddTrade[]): Map<number, EntryCheck[]> {
	const books = groupBy(
		trades.filter((trade) => trade.status !== TradeStatus.Pending),
		({ portfolioId, symbol, side }) =>
			JSON.stringify([portfolioId, symbol, side]),
	);
	return new Map([...books.values()].flatMap((book) => [...checkBook(book)]));
}

/**
 * Finds each trade that added to a losing trade: an entry at a worse price than
 * the average entry of what is still open in the same account, symbol and side.
 * Entries of one moment are one entry, but the trader types them in order. See "Added to a losing trade" in docs/metrics.md.
 */
export function losingAdds(trades: AddTrade[]): Map<number, AddCheck> {
	return new Map(
		Array.from(entryChecks(trades), ([id, entries]) => [
			id,
			deciding(entries)?.check ?? NOT_ADDED,
		]),
	);
}
