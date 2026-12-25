import { realizedAt, type TradeRecord } from "./analytics";
import { roundCents } from "./currency";
import { groupBy } from "./group-by";
import { type GroupSummary, summarizeGroup } from "./group-summary";
import { TradeStatus } from "./trade";
import { type DayClock, tradingDay } from "./trading-day";

export const INSIGHT_FOOTER =
	"Association in your journal. Not a cause and not a prediction.";

/** A convention, not a statistical test: below it, a difference is too noisy to show as a finding. */
export const FINDING_MIN_TRADES = 20;

/** A habit with fewer trades is not a finding: it gets no action and no "without them" line. */
export const HABIT_MIN_TRADES = 5;

export type TagFinding = {
	key: string;
	name: string;
	count: number;
	avgPnl: number;
	/** Null when the tag has fewer than FINDING_MIN_TRADES closed trades. */
	difference: number | null;
};

/** The comparison is the whole scope (owner decision Q4), so a tag on every trade shows no difference. */
export function tagFindings(
	byTag: (GroupSummary & { key: string; name: string })[],
	scope: GroupSummary,
): TagFinding[] {
	return byTag.map(({ key, name, count, avgPnl }) => ({
		key,
		name,
		count,
		avgPnl,
		difference:
			count >= FINDING_MIN_TRADES ? roundCents(avgPnl - scope.avgPnl) : null,
	}));
}

type SizingTrade = TradeRecord & {
	id: number;
	initialRiskAmount: string | null;
	initialRiskSnapshot: { accountCurrency: string } | null;
};

export type RiskCohort = {
	tradeIds: number[];
	/** Trades with an initial risk in the account currency. The others are unknown and stay in tradeIds. */
	withRisk: number;
	medianRisk: number | null;
};

export type SizingFinding = {
	afterLoss: RiskCohort;
	other: RiskCohort;
	/** Percent change of the after-loss median from the other median. Null when a cohort has fewer than FINDING_MIN_TRADES trades with an initial risk. */
	change: number | null;
};

function median(values: number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	if (sorted.length % 2) return sorted[middle];
	return (sorted[middle - 1] + sorted[middle]) / 2;
}

function riskCohort(trades: SizingTrade[], currency: string): RiskCohort {
	const risks = trades
		.filter((trade) => trade.initialRiskSnapshot?.accountCurrency === currency)
		.map((trade) => Number(trade.initialRiskAmount))
		.filter((risk) => risk > 0);
	const medianRisk = median(risks);
	return {
		tradeIds: trades.map((trade) => trade.id),
		withRisk: risks.length,
		medianRisk: medianRisk === null ? null : roundCents(medianRisk),
	};
}

type HistoryTrade = TradeRecord & { id: number };

const entriesInOrder = (history: HistoryTrade[]) =>
	history
		.filter((trade) => trade.status !== TradeStatus.Pending)
		.sort(
			(a, b) => a.entryDate.getTime() - b.entryDate.getTime() || a.id - b.id,
		);

/** The usual original risk of the trades that have one in the account currency. */
export const medianRisk = (trades: SizingTrade[], currency: string) =>
	riskCohort(trades, currency).medianRisk;

/** The first entry in the account after each matching exit, with the time of the latest such exit. */
function firstEntriesAfter(
	history: HistoryTrade[],
	isMatch: (trade: HistoryTrade) => boolean,
): Map<number, Date> {
	const byEntry = entriesInOrder(history);
	const exits = history
		.filter((trade) => trade.status === TradeStatus.Closed && isMatch(trade))
		.map(realizedAt)
		.sort((a, b) => a.getTime() - b.getTime());
	const entries = new Map<number, Date>();
	let next = 0;
	for (const exit of exits) {
		while (next < byEntry.length && byEntry[next].entryDate <= exit) next++;
		if (next < byEntry.length) entries.set(byEntry[next].id, exit);
	}
	return entries;
}

const isLoss = (trade: HistoryTrade) => trade.netPnl < 0;
const isWin = (trade: HistoryTrade) => trade.netPnl > 0;

/** The first entry in the account after the exit of each losing trade (owner decision Q5). */
export const tradesAfterLoss = (history: HistoryTrade[]): Set<number> =>
	new Set(firstEntriesAfter(history, isLoss).keys());

/** Compares the closed trades in scope that follow a loss with all other closed trades in scope. */
export function sizingAfterLoss(
	history: SizingTrade[],
	closed: SizingTrade[],
	currency: string,
): SizingFinding {
	return compareSizing(tradesAfterLoss(history), closed, currency);
}

/** For several accounts, the ids come from each account on its own. */
export function compareSizing(
	afterLossIds: Set<number>,
	closed: SizingTrade[],
	currency: string,
): SizingFinding {
	const afterLoss = riskCohort(
		closed.filter((t) => afterLossIds.has(t.id)),
		currency,
	);
	const other = riskCohort(
		closed.filter((t) => !afterLossIds.has(t.id)),
		currency,
	);
	const isEnough =
		afterLoss.withRisk >= FINDING_MIN_TRADES &&
		other.withRisk >= FINDING_MIN_TRADES;
	const change =
		isEnough && afterLoss.medianRisk !== null && other.medianRisk
			? Math.round((afterLoss.medianRisk / other.medianRisk - 1) * 100)
			: null;
	return { afterLoss, other, change };
}

export const TradingSession = {
	Asia: "ASIA",
	London: "LONDON",
	NewYork: "NEW_YORK",
	Other: "OTHER",
} as const;

export type TradingSession =
	(typeof TradingSession)[keyof typeof TradingSession];

/** Fixed UTC windows by entry time (owner decision Q6). A window includes fromHour and excludes toHour. */
export const SESSION_WINDOWS = [
	{ session: TradingSession.Asia, name: "Asia", fromHour: 0, toHour: 8 },
	{ session: TradingSession.London, name: "London", fromHour: 8, toHour: 13 },
	{
		session: TradingSession.NewYork,
		name: "New York",
		fromHour: 13,
		toHour: 21,
	},
	{ session: TradingSession.Other, name: "Other", fromHour: 21, toHour: 24 },
];

export function sessionOf(entryDate: Date): TradingSession {
	const hour = entryDate.getUTCHours();
	const window = SESSION_WINDOWS.find(
		(w) => hour >= w.fromHour && hour < w.toHour,
	);
	return window?.session ?? TradingSession.Other;
}

export const sessionName = (session: TradingSession) =>
	SESSION_WINDOWS.find((window) => window.session === session)?.name ?? session;

export type SessionFinding = (typeof SESSION_WINDOWS)[number] & {
	tradeIds: number[];
	count: number;
	avgPnl: number;
	/** Null when the session has fewer than FINDING_MIN_TRADES closed trades. */
	difference: number | null;
};

/** Each session against the whole scope, as tagFindings. */
export function sessionFindings(
	closed: { id: number; entryDate: Date; netPnl: number }[],
	scope: GroupSummary,
): SessionFinding[] {
	return SESSION_WINDOWS.map((window) => {
		const trades = closed.filter(
			(trade) => sessionOf(trade.entryDate) === window.session,
		);
		const { count, avgPnl } = summarizeGroup(trades.map((t) => t.netPnl));
		return {
			...window,
			tradeIds: trades.map((trade) => trade.id),
			count,
			avgPnl,
			difference:
				count >= FINDING_MIN_TRADES ? roundCents(avgPnl - scope.avgPnl) : null,
		};
	});
}

/** The groups of a trade that come from the trades around it. The Trades filter uses the same names. */
export const HabitGroup = {
	AfterLoss: "after-loss",
	AfterWin: "after-win",
	AfterOther: "after-other",
	DayFirst: "day-1",
	DaySecond: "day-2",
	DayThird: "day-3",
	DayFourth: "day-4",
	DayLater: "day-5",
	WaitUnder15: "wait-15",
	WaitUnder60: "wait-60",
	WaitUnder240: "wait-240",
	WaitLonger: "wait-longer",
} as const;

export type HabitGroup = (typeof HabitGroup)[keyof typeof HabitGroup];

export const HABIT_GROUP_LABEL: Record<HabitGroup, string> = {
	[HabitGroup.AfterLoss]: "After a loss",
	[HabitGroup.AfterWin]: "After a win",
	[HabitGroup.AfterOther]: "Other trades",
	[HabitGroup.DayFirst]: "1st trade of the day",
	[HabitGroup.DaySecond]: "2nd trade of the day",
	[HabitGroup.DayThird]: "3rd trade of the day",
	[HabitGroup.DayFourth]: "4th trade of the day",
	[HabitGroup.DayLater]: "5th trade of the day or later",
	[HabitGroup.WaitUnder15]: "Under 15 min after a loss",
	[HabitGroup.WaitUnder60]: "15 to 60 min after a loss",
	[HabitGroup.WaitUnder240]: "1 to 4 h after a loss",
	[HabitGroup.WaitLonger]: "4 h or more after a loss",
};

/** In the order of the day. The last group has no end. */
export const DAY_ORDER_GROUPS: HabitGroup[] = [
	HabitGroup.DayFirst,
	HabitGroup.DaySecond,
	HabitGroup.DayThird,
	HabitGroup.DayFourth,
	HabitGroup.DayLater,
];

/** A wait includes fromMinutes and excludes toMinutes. */
export const WAIT_WINDOWS = [
	{ group: HabitGroup.WaitUnder15, fromMinutes: 0, toMinutes: 15 },
	{ group: HabitGroup.WaitUnder60, fromMinutes: 15, toMinutes: 60 },
	{ group: HabitGroup.WaitUnder240, fromMinutes: 60, toMinutes: 240 },
	{ group: HabitGroup.WaitLonger, fromMinutes: 240, toMinutes: null },
];

export const SEQUENCE_GROUPS = [
	HabitGroup.AfterLoss,
	HabitGroup.AfterWin,
	HabitGroup.AfterOther,
];

/** Each trade is in one group. A trade that follows both a win and a loss is "After a loss", as in sizingAfterLoss. */
export function sequenceGroups(
	history: HistoryTrade[],
): (id: number) => HabitGroup {
	const afterLoss = firstEntriesAfter(history, isLoss);
	const afterWin = firstEntriesAfter(history, isWin);
	return (id) => {
		if (afterLoss.has(id)) return HabitGroup.AfterLoss;
		return afterWin.has(id) ? HabitGroup.AfterWin : HabitGroup.AfterOther;
	};
}

/** The place of each entry among all entries of its day in the account. */
export function dayOrderGroups(
	history: HistoryTrade[],
	clock: DayClock,
): (id: number) => HabitGroup | undefined {
	const groups = new Map<number, HabitGroup>();
	const countOf = new Map<string, number>();
	for (const trade of entriesInOrder(history)) {
		const day = tradingDay(trade.entryDate, clock);
		const before = countOf.get(day) ?? 0;
		countOf.set(day, before + 1);
		groups.set(
			trade.id,
			DAY_ORDER_GROUPS[Math.min(before, DAY_ORDER_GROUPS.length - 1)],
		);
	}
	return (id) => groups.get(id);
}

const MINUTE_MS = 60_000;

/** The time from the latest losing exit to the entry, for the "After a loss" trades only. */
export function waitGroups(
	history: HistoryTrade[],
): (id: number) => HabitGroup | undefined {
	const exits = firstEntriesAfter(history, isLoss);
	const entryOf = new Map(history.map((trade) => [trade.id, trade.entryDate]));
	return (id) => {
		const exit = exits.get(id);
		const entry = entryOf.get(id);
		if (!exit || !entry) return undefined;
		const minutes = (entry.getTime() - exit.getTime()) / MINUTE_MS;
		return WAIT_WINDOWS.find(
			({ toMinutes }) => toMinutes === null || minutes < toMinutes,
		)?.group;
	};
}

/** `habits` holds the keys of the habits of the trade. */
export type HabitTrade = { day: string; netPnl: number; habits: string[] };

export type SkipPoint = { day: string; actual: number; without: number };

/**
 * The result by day, with and without the trades of the chosen habits. A trade
 * leaves the line once, also when it has two of them. A position counts once,
 * with its whole net P&L, on the day of its last exit.
 */
export function resultWithout(trades: HabitTrade[], chosen: string[]) {
	const skips = new Set(chosen);
	const days = groupBy(trades, (trade) => trade.day);
	const points: SkipPoint[] = [];
	let actual = 0;
	let without = 0;
	let skipped = 0;
	for (const day of [...days.keys()].sort((a, b) => a.localeCompare(b))) {
		for (const trade of days.get(day) ?? []) {
			actual += trade.netPnl;
			if (trade.habits.some((habit) => skips.has(habit))) skipped += 1;
			else without += trade.netPnl;
		}
		points.push({
			day,
			actual: roundCents(actual),
			without: roundCents(without),
		});
	}
	return {
		points,
		skipped,
		actual: roundCents(actual),
		without: roundCents(without),
	};
}
