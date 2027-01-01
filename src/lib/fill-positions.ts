import Decimal from "decimal.js";
import type { BrokerFill, BrokerTrade } from "./import-batch";
import { subtractImportMoney, sumImportMoney } from "./import-values";
import { ExecutionKind } from "./position";
import { TradeSide } from "./trade";

/** What the platform says that a fill does. */
export const FillEffect = {
	Open: "open",
	Close: "close",
	/** It closes a position, and the rest opens one of the other side. */
	Reverse: "reverse",
} as const;
export type FillEffect = (typeof FillEffect)[keyof typeof FillEffect];

export type Fill = {
	number: string;
	symbol: string;
	side: TradeSide;
	executedAt: string;
	price: string;
	quantity: string;
	/** Signed: -1.5 is a cost. */
	costs: string;
	/**
	 * The result of the part that closes, after all costs. An opening has one when the broker
	 * moves the loss of an earlier trade to it (a wash sale). Its exit is then lower by the same.
	 */
	result: string;
	effect: FillEffect | null;
};

/** A question that a file cannot answer about how a position started. */
export const OpeningQuestion = {
	/** A sale has no purchase, and the file does not say if it opens a short. */
	IsShort: "is-short",
	/** A fill closes more than JotTrade knows. */
	Unopened: "unopened",
} as const;
export type OpeningQuestion =
	(typeof OpeningQuestion)[keyof typeof OpeningQuestion];

export type FillPosition = {
	/** The number of the fill that opened it. */
	ticket: string;
	symbol: string;
	side: TradeSide;
	legs: BrokerFill[];
	costs: string;
	/** The fills that this file has. */
	fills: Fill[];
	/** What these fills realized. */
	result: string;
	question: OpeningQuestion | null;
	hints: string[];
};

const GAP_HINT =
	"An earlier position in this symbol is still open in your journal, but this file shows that it is closed. Import the file of the period between them too.";
const UNKNOWN_SIZE_HINT =
	"JotTrade does not know the size that you held in this symbol before this file. Check this trade.";

const sizeOf = (legs: BrokerFill[]) =>
	legs.reduce(
		(size, { kind, quantity }) =>
			kind === ExecutionKind.Entry ? size.plus(quantity) : size.minus(quantity),
		new Decimal(0),
	);

function addLeg(
	position: FillPosition,
	fill: Fill,
	kind: ExecutionKind,
	part: { quantity: string; costs: string } = fill,
) {
	const isExit = kind === ExecutionKind.Exit;
	// The exit of a reversal has the whole result of its fill.
	const result = isExit || part === fill ? fill.result : "0";
	position.legs.push({
		kind,
		executedAt: fill.executedAt,
		price: fill.price,
		quantity: part.quantity,
		// A fill has no negative fee, and an exchange can pay a rebate. The result has it.
		fees: Decimal.max(new Decimal(part.costs).negated(), 0).toFixed(),
		exitQuoteToAccountRate: null,
		realizedPnl: isExit || Number(result) ? result : null,
		sourceTradeId: null,
	});
	position.costs = sumImportMoney([position.costs, part.costs]);
	position.result = sumImportMoney([position.result, result]);
	position.fills.push(fill);
}

const emptyPosition = (fill: Fill): FillPosition => ({
	ticket: fill.number,
	symbol: fill.symbol,
	side: fill.side,
	legs: [],
	costs: "0",
	fills: [],
	result: "0",
	question: null,
	hints: [],
});

function openPosition(fill: Fill, part?: { quantity: string; costs: string }) {
	const position = emptyPosition(fill);
	addLeg(position, fill, ExecutionKind.Entry, part);
	return position;
}

/** The costs of a fill for a part of its size. The two parts together are the whole. */
function splitFill(fill: Fill, closed: Decimal) {
	const quantity = new Decimal(fill.quantity);
	const costs = new Decimal(fill.costs)
		.times(closed)
		.div(quantity)
		.toDecimalPlaces(8)
		.toFixed();
	return {
		exit: { quantity: closed.toFixed(), costs },
		entry: {
			quantity: quantity.minus(closed).toFixed(),
			costs: subtractImportMoney(fill.costs, costs),
		},
	};
}

/** Walks through the fills of one contract. `done` gets each position that the file touches. */
function walker(done: FillPosition[]) {
	const askOpening = (fills: Fill[]) => {
		const last = done.at(-1);
		const position =
			last?.question === OpeningQuestion.Unopened
				? last
				: { ...emptyPosition(fills[0]), question: OpeningQuestion.Unopened };
		if (position !== last) done.push(position);
		position.fills.push(...fills);
	};
	const open = (fill: Fill, part?: { quantity: string; costs: string }) => {
		const position = openPosition(fill, part);
		if (done.some(({ question }) => question === OpeningQuestion.Unopened))
			position.hints.push(UNKNOWN_SIZE_HINT);
		if (!fill.effect && fill.side === TradeSide.Short)
			position.question = OpeningQuestion.IsShort;
		return position;
	};
	const start = (fill: Fill) => {
		if (
			fill.effect === FillEffect.Close ||
			fill.effect === FillEffect.Reverse ||
			// Without a mark, a realized result shows that the fill closes something.
			(!fill.effect && Number(fill.result))
		) {
			askOpening([fill]);
			return null;
		}
		return open(fill);
	};
	const reduce = (current: FillPosition, fill: Fill) => {
		const held = sizeOf(current.legs);
		if (held.gte(fill.quantity)) {
			addLeg(current, fill, ExecutionKind.Exit);
			// The platform says that a part opens, so the size was smaller there.
			if (
				fill.effect === FillEffect.Reverse &&
				!current.hints.includes(UNKNOWN_SIZE_HINT)
			)
				current.hints.push(UNKNOWN_SIZE_HINT);
			if (held.gt(fill.quantity)) return current;
			done.push(current);
			return null;
		}
		if (fill.effect === FillEffect.Close) {
			askOpening([...current.fills, fill]);
			return null;
		}
		const { exit, entry } = splitFill(fill, held);
		addLeg(current, fill, ExecutionKind.Exit, exit);
		done.push(current);
		return open(fill, entry);
	};
	return (current: FillPosition | null, fill: Fill): FillPosition | null => {
		if (!current) return start(fill);
		if (current.side === fill.side) {
			if (fill.effect === FillEffect.Close) askOpening([fill]);
			else addLeg(current, fill, ExecutionKind.Entry);
			return current;
		}
		if (fill.effect !== FillEffect.Open) return reduce(current, fill);
		if (current.fills.length) done.push(current);
		const next = open(fill);
		next.hints.push(GAP_HINT);
		return next;
	};
}

/** The recorded part of a position before the first fill of the file. */
export function recordedStart(
	trade: BrokerTrade,
	firstFillAt: string,
): FillPosition | null {
	const all = trade.fills ?? [];
	const legs = all.filter(({ executedAt }) => executedAt < firstFillAt);
	if (!legs.length || !trade.brokerTicket || sizeOf(legs).lte(0)) return null;
	const fees = sumImportMoney(legs.map((leg) => leg.fees));
	return {
		ticket: trade.brokerTicket,
		symbol: trade.symbol,
		side: trade.side as TradeSide,
		legs,
		costs:
			legs.length === all.length && trade.brokerCommission
				? trade.brokerCommission
				: subtractImportMoney("0", fees),
		fills: [],
		result: "0",
		question: null,
		hints: [],
	};
}

/**
 * Makes positions from the fills of one contract, in the order of time. Only the size decides
 * when a position ends, and what the platform says about a fill. Time never joins two of them.
 */
export function positionsOfFills(
	fills: Fill[],
	recorded: FillPosition | null,
): FillPosition[] {
	const done: FillPosition[] = [];
	const next = walker(done);
	let current = recorded;
	for (const fill of fills) current = next(current, fill);
	if (current?.fills.length) done.push(current);
	return done;
}
