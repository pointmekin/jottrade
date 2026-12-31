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

/** One add is enough. Without one, an unknown entry makes the trade unknown. */
function combined(before: AddCheck | undefined, next: AddCheck): AddCheck {
	if (!before || before.outcome === AddOutcome.NotAdded) return next;
	if (before.outcome === AddOutcome.Added) return before;
	return next.outcome === AddOutcome.Added ? next : before;
}

/** The trades of one account, symbol and side. */
function checkBook(trades: AddTrade[]): Map<number, AddCheck> {
	const checks = new Map<number, AddCheck>(
		trades.map((trade) => [
			trade.id,
			trade.isAverage ? unknown(AddGap.OwnEntries) : NOT_ADDED,
		]),
	);
	const lots = new Map<number, Lot>();
	const moments = groupBy(trades.flatMap(eventsOf), ({ at }) => at.getTime());
	const applyExits = (events: FillEvent[], phase: number) => {
		for (const event of events.filter((item) => item.phase === phase)) {
			const lot = lots.get(event.trade.id);
			const left = lot && leave(lot, event);
			if (left) lots.set(event.trade.id, left);
			else lots.delete(event.trade.id);
		}
	};
	for (const time of [...moments.keys()].sort((a, b) => a - b)) {
		const events = moments.get(time) ?? [];
		applyExits(events, Phase.ExitBefore);
		const entries = events.filter(({ phase }) => phase === Phase.Entry);
		const open = [...lots.values()];
		for (const event of entries) {
			const { id } = event.trade;
			checks.set(id, combined(checks.get(id), checkEntry(event, open)));
		}
		for (const event of entries)
			lots.set(event.trade.id, enter(lots.get(event.trade.id), event));
		applyExits(events, Phase.ExitAfter);
	}
	return checks;
}

/**
 * Finds each trade that added to a losing trade: an entry at a worse price than
 * the average entry of what is still open in the same account, symbol and side.
 * Entries of one moment are one entry. See "Added to a losing trade" in docs/metrics.md.
 */
export function losingAdds(trades: AddTrade[]): Map<number, AddCheck> {
	const books = groupBy(
		trades.filter((trade) => trade.status !== TradeStatus.Pending),
		({ portfolioId, symbol, side }) =>
			JSON.stringify([portfolioId, symbol, side]),
	);
	return new Map([...books.values()].flatMap((book) => [...checkBook(book)]));
}
