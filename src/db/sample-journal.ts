import type {
	cashFlows,
	portfolios,
	reviewPeriods,
	reviewSourceTrades,
	riskRuleVersions,
	strategies,
	trades,
} from "@/db/schema";
import { AccountKind } from "@/lib/account";
import { AccountEntryKind } from "@/lib/account-entry";
import { isWeekdayKey, nextDayKey, previousDayKey } from "@/lib/date";
import { buildPlaybookCheck, CriterionResult } from "@/lib/playbook-check";
import { calculateManualPnl } from "@/lib/pnl-context";
import { ReviewKind, ReviewStatus, summarizeReview } from "@/lib/review";
import { currentExecutionFingerprint } from "@/lib/review-execution-fingerprint";
import {
	SAMPLE_ACCOUNT_NAME,
	SAMPLE_CURRENCY,
	SAMPLE_DEPOSIT,
	SAMPLE_REVIEW,
	SAMPLE_REVIEW_DAY,
	SAMPLE_RULES,
	SAMPLE_START,
	SAMPLE_STRATEGIES,
	SAMPLE_SYMBOLS,
	SAMPLE_TRADES,
	SampleSetup,
	type SampleTrade,
} from "@/lib/sample-trades";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { calculateInitialRisk } from "@/lib/trade-risk";
import { instantOf, MIDNIGHT, tradingDay } from "@/lib/trading-day";
import { reviewTradeSnapshot } from "./reviews";

type StrategyRow = typeof strategies.$inferInsert & {
	id: number;
	criteriaVersion: number;
};

export type SampleIds = {
	account: number;
	review: number;
	strategies: Record<SampleSetup, number>;
	/** One for each of `SAMPLE_TRADES`. */
	trades: number[];
};
type Owner = { userId: string; portfolioId: number };

const MINUTE_MS = 60_000;
const DEPOSIT_TIME = "08:00";
const REVIEW_TIME = "21:00";
const RISK_PERCENT = 1;
const TARGET_R = 2;
/** The commission of one lot, in and out. */
const FEE_PER_LOT = 6;
const WEEK_STARTS_ON = 1;

/** The weekdays before today: 1 is the last one. */
function weekdaysBefore(today: string, count: number) {
	const days = [today];
	let day = today;
	while (days.length <= count) {
		day = previousDayKey(day);
		if (isWeekdayKey(day)) days.push(day);
	}
	return days;
}

type Clock = (ago: number, time: string) => Date;

/** Rounded down, so the risk is never over the limit by a rounding. */
function sizeOf(spec: SampleTrade, balance: number, perLot: number) {
	const risk = (balance * (spec.risk ?? RISK_PERCENT)) / 100;
	return (Math.floor((risk / perLot) * 100) / 100).toFixed(2);
}

function pricesOf({ symbol, side, entry, stop, r }: SampleTrade) {
	const { digits } = SAMPLE_SYMBOLS[symbol];
	const direction = side === TradeSide.Long ? 1 : -1;
	const at = (times: number) =>
		(entry + direction * times * stop).toFixed(digits);
	return {
		entryPrice: at(0),
		stopPrice: at(-1),
		targetPrice: at(TARGET_R),
		exitPrice: r === null ? null : at(r),
	};
}

function checkOf(spec: SampleTrade, strategy: StrategyRow, checkedAt: Date) {
	const results = Object.fromEntries(
		(strategy.criteria ?? []).map(({ id }, index) => [
			id,
			spec.brokePlan && index === 1
				? CriterionResult.Broke
				: CriterionResult.Followed,
		]),
	);
	return buildPlaybookCheck(
		{ ...strategy, criteria: strategy.criteria ?? [] },
		results,
		checkedAt,
	);
}

type TradeInput = {
	id: number;
	owner: Owner;
	balance: number;
	strategy: StrategyRow | null;
	at: Clock;
};

type ReviewInput = {
	strategy: StrategyRow | null;
	reviewedAt: Date;
	row: Parameters<typeof currentExecutionFingerprint>[0] & {
		exitDate: Date | null;
	};
};

/** What the trader said about a trade when they reviewed it. */
const reviewOf = async (
	spec: SampleTrade,
	{ strategy, reviewedAt, row }: ReviewInput,
) => ({
	executionRating: spec.rating ?? null,
	isRatedAfterExit: spec.rating === undefined ? null : true,
	playbookCheck:
		strategy && row.exitDate ? checkOf(spec, strategy, row.exitDate) : null,
	reviewedAt,
	reviewedExecutionFingerprint: await currentExecutionFingerprint(row),
	reviewedEditRevision: 0,
});

/** The numbers come from the functions of "Log trade", so each page agrees with them. */
async function tradeRow(
	spec: SampleTrade,
	{ id, owner, balance, strategy, at }: TradeInput,
) {
	const { symbol, side } = spec;
	const entryDate = at(spec.ago, spec.at);
	const { entryPrice, stopPrice, targetPrice, exitPrice } = pricesOf(spec);
	const plan = {
		symbol,
		side,
		entryPrice,
		targetPrice,
		initialStopPrice: stopPrice,
		entryDate: entryDate.toISOString(),
		accountCurrency: SAMPLE_CURRENCY,
		balanceAccount: balance.toFixed(2),
	};
	const capturedAt = entryDate.toISOString();
	const oneLot = calculateInitialRisk({ ...plan, quantity: "1" }, capturedAt);
	const quantity = sizeOf(spec, balance, Number(oneLot.initialRiskAmount));
	const fees = (Number(quantity) * FEE_PER_LOT).toFixed(2);
	const exitDate = exitPrice
		? new Date(entryDate.getTime() + spec.minutes * MINUTE_MS)
		: null;
	const pnl =
		exitPrice && exitDate
			? calculateManualPnl(
					{
						symbol,
						side,
						entryPrice,
						exitPrice,
						exitDate: exitDate.toISOString(),
						quantity,
						fees,
						accountCurrency: SAMPLE_CURRENCY,
					},
					exitDate.toISOString(),
				)
			: null;
	const row = {
		id,
		...owner,
		symbol,
		side,
		status: exitDate ? TradeStatus.Closed : TradeStatus.Open,
		entryDate,
		exitDate,
		entryPrice,
		exitPrice,
		quantity,
		fees,
		targetPrice,
		...calculateInitialRisk({ ...plan, quantity }, capturedAt),
		managementStopPrice: stopPrice,
		netPnl: pnl?.netPnl ?? null,
		returnPercent: pnl?.returnPercent ?? null,
		pnlCalculationSnapshot: pnl?.pnlCalculationSnapshot ?? null,
		exitQuoteToAccountRate: pnl?.exitQuoteToAccountRate ?? null,
		setupId: strategy?.id ?? null,
		notes: spec.note ?? null,
		mistake: spec.mistake ?? null,
		confidence: spec.confidence ?? null,
	} satisfies typeof trades.$inferInsert;
	if (spec.ago < SAMPLE_REVIEW_DAY) return row;
	const reviewedAt = at(spec.ago, REVIEW_TIME);
	return { ...row, ...(await reviewOf(spec, { strategy, reviewedAt, row })) };
}

type SampleTradeRow = Awaited<ReturnType<typeof tradeRow>>;

async function tradeRows(
	owner: Owner,
	ids: number[],
	setups: Record<SampleSetup, StrategyRow>,
	at: Clock,
) {
	const rows: SampleTradeRow[] = [];
	let balance = Number(SAMPLE_DEPOSIT);
	for (const [index, spec] of SAMPLE_TRADES.entries()) {
		const strategy = spec.setup && setups[spec.setup];
		// The size of a trade needs the balance after the trade before it.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		const row = await tradeRow(spec, {
			id: ids[index],
			owner,
			balance,
			strategy,
			at,
		});
		balance += Number(row.netPnl ?? 0);
		rows.push(row);
	}
	return rows;
}

async function reviewRows(
	owner: Owner,
	reviewId: number,
	{
		day,
		timeZone,
		finishedAt,
		dayTrades,
	}: {
		day: string;
		timeZone: string;
		finishedAt: Date;
		dayTrades: SampleTradeRow[];
	},
) {
	const snapshots = await Promise.all(
		dayTrades.map((trade) => reviewTradeSnapshot(trade)),
	);
	const review: typeof reviewPeriods.$inferInsert = {
		id: reviewId,
		...owner,
		...SAMPLE_REVIEW,
		kind: ReviewKind.Daily,
		status: ReviewStatus.Complete,
		periodStart: day,
		periodEndExclusive: nextDayKey(day),
		timezoneSnapshot: timeZone,
		weekStartsOnSnapshot: WEEK_STARTS_ON,
		currencySnapshot: SAMPLE_CURRENCY,
		revision: 1,
		createdAt: finishedAt,
		updatedAt: finishedAt,
		completedAt: finishedAt,
		resultSnapshot: summarizeReview(snapshots, []),
	};
	const links: (typeof reviewSourceTrades.$inferInsert)[] = snapshots.map(
		(snapshot) => ({
			reviewId,
			tradeId: snapshot.id,
			executionFingerprint: snapshot.executionFingerprint,
			snapshot,
			includedInSnapshot: true,
			linkedAt: finishedAt,
		}),
	);
	return { review, links };
}

/** Every row of the sample. The days count back from `now`, and no trade is on the day of `now`. */
export async function buildSampleJournal({
	userId,
	timeZone,
	now,
	ids,
}: {
	userId: string;
	timeZone: string;
	now: Date;
	ids: SampleIds;
}) {
	const days = weekdaysBefore(
		tradingDay(now, { timeZone, dayEndsAt: MIDNIGHT }),
		SAMPLE_START,
	);
	const at: Clock = (ago, time) =>
		instantOf(Date.parse(`${days[ago]}T${time}:00Z`), timeZone);
	const owner = { userId, portfolioId: ids.account };
	const startedAt = at(SAMPLE_START, DEPOSIT_TIME);
	const strategyRow = (setup: SampleSetup): StrategyRow => ({
		...SAMPLE_STRATEGIES[setup],
		id: ids.strategies[setup],
		userId,
		criteriaVersion: 1,
		sampleAccountId: ids.account,
	});
	const setups = {
		[SampleSetup.Breakout]: strategyRow(SampleSetup.Breakout),
		[SampleSetup.Pullback]: strategyRow(SampleSetup.Pullback),
	};
	const rows = await tradeRows(owner, ids.trades, setups, at);
	const account: typeof portfolios.$inferInsert = {
		id: ids.account,
		userId,
		name: SAMPLE_ACCOUNT_NAME,
		description: "Invented trades to look around with.",
		kind: AccountKind.Demo,
		currency: SAMPLE_CURRENCY,
		reviewTimezone: timeZone,
		reviewWeekStartsOn: WEEK_STARTS_ON,
		isSample: true,
	};
	const deposit: typeof cashFlows.$inferInsert = {
		...owner,
		occurredAt: startedAt,
		amount: SAMPLE_DEPOSIT,
		kind: AccountEntryKind.Deposit,
	};
	const rules: typeof riskRuleVersions.$inferInsert = {
		...owner,
		version: 1,
		rules: SAMPLE_RULES,
		timezone: timeZone,
		effectiveFrom: startedAt,
	};
	return {
		account,
		strategies: Object.values(setups),
		deposit,
		rules,
		trades: rows,
		tradeTags: SAMPLE_TRADES.flatMap(({ tags = [] }, index) =>
			tags.map((name) => ({ tradeId: ids.trades[index], name })),
		),
		...(await reviewRows(owner, ids.review, {
			day: days[SAMPLE_REVIEW_DAY],
			timeZone,
			finishedAt: at(SAMPLE_REVIEW_DAY, REVIEW_TIME),
			dayTrades: rows.filter(
				(_, index) => SAMPLE_TRADES[index].ago === SAMPLE_REVIEW_DAY,
			),
		})),
	};
}
