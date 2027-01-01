import Decimal from "decimal.js";
import { z } from "zod";
import { AccountEntryKind } from "./account-entry";
import { realizedAt } from "./analytics";
import { winRateOf } from "./group-summary";
import { ExecutionKind } from "./position";
import type {
	ReviewExecutionFacts,
	ReviewSemanticValues,
} from "./review-execution-fingerprint";
import { TradeStatus } from "./trade";
import { outcomeOf, TradeOutcome } from "./trade-outcome";
import {
	type DayClock,
	isSameClock,
	MIDNIGHT,
	tradingDay,
} from "./trading-day";

export const ReviewKind = { Daily: "DAILY", Weekly: "WEEKLY" } as const;
export type ReviewKind = (typeof ReviewKind)[keyof typeof ReviewKind];
export const ReviewStatus = { Draft: "DRAFT", Complete: "COMPLETE" } as const;
export type ReviewStatus = (typeof ReviewStatus)[keyof typeof ReviewStatus];
export const REVIEW_FIELDS = [
	"intent",
	"execution",
	"lesson",
	"nextAction",
	"notes",
	"commitmentReflection",
] as const;
export const reviewFieldsSchema = z.object({
	intent: z.string().max(10000),
	execution: z.string().max(10000),
	lesson: z.string().max(10000),
	nextAction: z.string().max(10000),
	notes: z.string().max(10000),
	commitmentReflection: z.string().max(10000),
});
export type ReviewFields = z.infer<typeof reviewFieldsSchema>;
export const EMPTY_REVIEW_FIELDS: ReviewFields = {
	intent: "",
	execution: "",
	lesson: "",
	nextAction: "",
	notes: "",
	commitmentReflection: "",
};
export type ReviewWindow = {
	periodStart: string;
	periodEndExclusive: string;
	timezoneSnapshot: string;
	dayEndsAtSnapshot: number;
};
/** The day that a review was made with. */
export const reviewClock = ({
	timezoneSnapshot,
	dayEndsAtSnapshot,
}: Pick<ReviewWindow, "timezoneSnapshot" | "dayEndsAtSnapshot">): DayClock => ({
	timeZone: timezoneSnapshot,
	dayEndsAt: dayEndsAtSnapshot,
});

type StoredReview = ReviewWindow & {
	status: ReviewStatus;
	resultSnapshot: ReviewResultSnapshot | null;
};

/**
 * The review counts other days than the account does now. When both days end at
 * midnight, a review keeps its own time zone, as before the setting existed.
 */
export function hasOtherDay(
	review: Pick<ReviewWindow, "timezoneSnapshot" | "dayEndsAtSnapshot">,
	account: DayClock,
) {
	const own = reviewClock(review);
	return (
		!isSameClock(own, account) &&
		(own.dayEndsAt !== MIDNIGHT || account.dayEndsAt !== MIDNIGHT)
	);
}

/** A review that was finished once has facts of its day, also after it is opened again. */
const wasFinished = ({
	status,
	resultSnapshot,
}: Pick<StoredReview, "status" | "resultSnapshot">) =>
	status === ReviewStatus.Complete || resultSnapshot !== null;

/** A draft follows the day of the account. A review that was finished keeps the day that it was made with. */
export const followsAccountDay = (
	review: Omit<StoredReview, "periodStart" | "periodEndExclusive">,
	account: DayClock,
) => !wasFinished(review) && hasOtherDay(review, account);

export function windowOf(
	review: StoredReview,
	account: DayClock,
): ReviewWindow {
	const { periodStart, periodEndExclusive } = review;
	const { timeZone, dayEndsAt } = followsAccountDay(review, account)
		? account
		: reviewClock(review);
	return {
		periodStart,
		periodEndExclusive,
		timezoneSnapshot: timeZone,
		dayEndsAtSnapshot: dayEndsAt,
	};
}
export type ReviewTradeSnapshot = {
	id: number;
	symbol: string;
	side: string;
	status: string | null;
	entryDate: string;
	exitDate: string | null;
	netPnl: string | null;
	/** Not in the snapshots from before the breakeven setting. They count by the sign of the result. */
	outcome?: TradeOutcome;
	notes: string | null;
	/** Not in the snapshots from before the review showed the mistakes. */
	mistake?: string | null;
	executionFacts: ReviewExecutionFacts;
	executionFingerprint: string;
	fills?: ReviewFillSnapshot[];
};
export type ReviewFillSnapshot = {
	kind: ExecutionKind;
	executedAt: string;
	price: string;
	quantity: string;
	fees: string;
	realizedPnl: string | null;
	closesPosition: boolean;
};
/** What the trader said to do next, in the review that this one looks back on. */
export type ReviewPromise = {
	reviewId: number;
	text: string;
	/** Null when that review no longer exists. */
	kind: ReviewKind | null;
	periodStart: string | null;
	periodEndExclusive: string | null;
};
type StoredFill = Omit<ReviewFillSnapshot, "executedAt" | "closesPosition"> & {
	executedAt: Date;
};
export type ReviewCashFlowSnapshot = {
	id: number;
	occurredAt: string;
	amount: string;
	kind: AccountEntryKind;
	note: string | null;
	brokerFacts: ReviewSemanticValues | null;
	executionFingerprint: string;
};
export type ReviewResultSnapshot = {
	tradePnl: string | null;
	adjustmentPnl: string;
	tradingPnl: string | null;
	netDeposits: string;
	closedTradeCount: number;
	missingPnlCount: number;
	winRate: number | null;
	payoffRatio: number | null;
};
export function isReviewDay(day: string, window: ReviewWindow) {
	return day >= window.periodStart && day < window.periodEndExclusive;
}
/** The fills of a position in the window. The last exit of a closed position takes the rounding rest, as in `toRealizations`. */
export function reviewFills(
	trade: { status: string | null; netPnl: string | null },
	fills: StoredFill[],
	window: ReviewWindow,
): ReviewFillSnapshot[] {
	const exits = fills.filter((f) => f.kind === ExecutionKind.Exit);
	const finalExit =
		trade.status === TradeStatus.Closed ? exits.at(-1) : undefined;
	const earlier = exits
		.filter((f) => f !== finalExit)
		.reduce((sum, f) => sum.plus(f.realizedPnl ?? 0), new Decimal(0));
	return fills
		.filter((f) =>
			isReviewDay(tradingDay(f.executedAt, reviewClock(window)), window),
		)
		.map((f) => ({
			kind: f.kind,
			executedAt: f.executedAt.toISOString(),
			price: f.price,
			quantity: f.quantity,
			fees: f.fees,
			realizedPnl:
				f === finalExit && trade.netPnl !== null
					? new Decimal(trade.netPnl).minus(earlier).toFixed(2)
					: f.realizedPnl,
			closesPosition: f === finalExit,
		}));
}
/** A position with fills is in the window when one of its fills is; `fills` are its fills in the window. */
export function tradeInReview(
	trade: { status: string | null; entryDate: Date; exitDate: Date | null },
	window: ReviewWindow,
	fills?: ReviewFillSnapshot[],
) {
	if (fills) return fills.length > 0;
	const at =
		trade.status === TradeStatus.Closed ? realizedAt(trade) : trade.entryDate;
	return isReviewDay(tradingDay(at, reviewClock(window)), window);
}
/** A finished review keeps the outcome that it was made with. */
export const reviewOutcome = ({
	outcome,
	netPnl,
}: Pick<ReviewTradeSnapshot, "outcome" | "netPnl">) =>
	outcome ?? outcomeOf({ netPnl });

export function summarizeReview(
	trades: ReviewTradeSnapshot[],
	flows: ReviewCashFlowSnapshot[],
): ReviewResultSnapshot {
	const closed = trades.filter((t) =>
		t.fills
			? t.fills.some((f) => f.closesPosition)
			: t.status === TradeStatus.Closed,
	);
	const known = closed.flatMap((t) => (t.netPnl === null ? [] : [t.netPnl]));
	const resultsOf = (outcome: TradeOutcome) =>
		closed.flatMap((t) =>
			t.netPnl !== null && reviewOutcome(t) === outcome ? [t.netPnl] : [],
		);
	const cash = trades.flatMap((t) => {
		if (!t.fills)
			return t.status === TradeStatus.Closed && t.netPnl !== null
				? [t.netPnl]
				: [];
		return t.fills.flatMap((f) =>
			f.realizedPnl === null ? [] : [f.realizedPnl],
		);
	});
	const amounts = [...known, ...cash, ...flows.map((f) => f.amount)];
	const integerDigits = amounts.reduce(
		(digits, value) => Math.max(digits, value.split(".")[0].length),
		1,
	);
	const fractionDigits = amounts.reduce(
		(digits, value) => Math.max(digits, value.split(".")[1]?.length ?? 0),
		0,
	);
	const Exact = Decimal.clone({
		precision:
			integerDigits + fractionDigits + String(amounts.length).length + 4,
	});
	const sum = (values: string[]) =>
		values.reduce((total, value) => total.plus(value), new Exact(0));
	const wins = resultsOf(TradeOutcome.Win);
	const losses = resultsOf(TradeOutcome.Loss);
	const missingPnlCount = closed.length - known.length;
	const tradePnl = missingPnlCount ? null : sum(cash).toFixed();
	const adjustmentPnl = sum(
		flows
			.filter((f) => f.kind === AccountEntryKind.Adjustment)
			.map((f) => f.amount),
	).toFixed();
	const netDeposits = sum(
		flows
			.filter((f) => f.kind !== AccountEntryKind.Adjustment)
			.map((f) => f.amount),
	).toFixed();
	let payoffRatio: number | null = null;
	if (wins.length && losses.length)
		payoffRatio = sum(wins)
			.div(wins.length)
			.div(sum(losses).div(losses.length).neg())
			.toNumber();
	return {
		tradePnl,
		adjustmentPnl,
		tradingPnl:
			tradePnl === null
				? null
				: new Exact(tradePnl).plus(adjustmentPnl).toFixed(),
		netDeposits,
		closedTradeCount: closed.length,
		missingPnlCount,
		winRate: missingPnlCount ? null : winRateOf(wins.length, losses.length),
		payoffRatio: missingPnlCount ? null : payoffRatio,
	};
}

export const REVIEW_QUEUE_PAGE_SIZE = 50;
