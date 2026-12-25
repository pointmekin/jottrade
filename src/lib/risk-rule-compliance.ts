import { type DateRange, realizedAt } from "./analytics";
import { roundCents } from "./currency";
import { dayStartBalances } from "./day-start-balances";
import {
	cooldown,
	dailyLoss,
	RiskRuleKind,
	type RuleContext,
	type RuleEntry,
	RuleOutcome,
	type RulePlan,
	type RuleResult,
	type RuleTrade,
	type RuleVersion,
	tradeRiskAmount,
	tradeRiskPercent,
	versionInEffect,
} from "./risk-rule-evaluation";
import { DailyLossUnit } from "./risk-rules";
import { TradeStatus } from "./trade";
import {
	accountClock,
	clockKey,
	type DayClock,
	isSameClock,
	MIDNIGHT,
	tradingDay,
	tradingDayStart,
} from "./trading-day";

export const ComplianceUnit = { Day: "day", Trade: "trade" } as const;
export type ComplianceUnit =
	(typeof ComplianceUnit)[keyof typeof ComplianceUnit];

export type ComplianceTrade = RuleTrade & {
	id: number;
	imported: boolean;
	plan: RulePlan;
};

export type ComplianceHistory = {
	versions: RuleVersion[];
	currency: string;
	trades: ComplianceTrade[];
	cashFlows: { occurredAt: Date; amount: number; kind?: string }[];
};

export type RuleTally = {
	kind: RiskRuleKind;
	unit: ComplianceUnit;
	pass: number;
	violated: number;
	unknown: number;
};

export type RuleViolation = {
	kind: RiskRuleKind;
	at: string;
	dayKey: string;
	tradeId: number | null;
	version: number;
	timezone: string;
	dayEndsAt: number;
	limit: number | null;
	actual: number | null;
	sourceTradeIds: number[];
	imported: boolean;
};

export type RuleCompliance = {
	tallies: RuleTally[];
	violations: RuleViolation[];
	versions: number[];
	/** A page from before the setting reads only the time zones. */
	timezones: string[];
	clocks: DayClock[];
};

/** A day with one or more checks, with the worst result of its checks. */
export type RuleDay = {
	dayKey: string;
	outcome: Exclude<RuleOutcome, typeof RuleOutcome.NotSet>;
};

const UNIT: Record<RiskRuleKind, ComplianceUnit> = {
	[RiskRuleKind.TradeRiskAmount]: ComplianceUnit.Trade,
	[RiskRuleKind.TradeRiskPercent]: ComplianceUnit.Trade,
	[RiskRuleKind.DailyLoss]: ComplianceUnit.Day,
	[RiskRuleKind.DailyTradeCount]: ComplianceUnit.Day,
	[RiskRuleKind.Cooldown]: ComplianceUnit.Trade,
};

const inRange = (date: Date, { from, to }: DateRange) =>
	(!from || date >= from) && (!to || date <= to);

const isClosed = (trade: RuleTrade) => trade.status === TradeStatus.Closed;

const emptyContext = (
	history: ComplianceHistory,
	version: RuleVersion,
): RuleContext => ({
	currency: history.currency,
	version,
	dayKey: null,
	realizedPnl: 0,
	missingPnlCount: 0,
	enteredCount: 0,
	dayStartBalance: null,
	recentClosed: [],
});

type SortedTrades = {
	entered: ComplianceTrade[];
	closed: ComplianceTrade[];
};

class Tally {
	private readonly counts = new Map<RiskRuleKind, RuleTally>();
	private readonly dayOutcomes = new Map<string, RuleDay["outcome"]>();
	readonly violations: RuleViolation[] = [];
	readonly versions = new Set<number>();
	readonly clocks = new Map<string, DayClock>();

	add(
		result: RuleResult,
		version: RuleVersion,
		fields: Omit<
			RuleViolation,
			"kind" | "version" | "timezone" | "dayEndsAt" | "limit" | "actual"
		>,
	) {
		if (result.outcome === RuleOutcome.NotSet) return;
		this.addDay(fields.dayKey, result.outcome);
		this.versions.add(version.version);
		const clock = accountClock(version);
		this.clocks.set(clockKey(clock), clock);
		const tally = this.counts.get(result.kind) ?? {
			kind: result.kind,
			unit: UNIT[result.kind],
			pass: 0,
			violated: 0,
			unknown: 0,
		};
		if (result.outcome === RuleOutcome.Pass) tally.pass += 1;
		if (result.outcome === RuleOutcome.Unknown) tally.unknown += 1;
		if (result.outcome === RuleOutcome.Violated) {
			tally.violated += 1;
			this.violations.push({
				kind: result.kind,
				version: version.version,
				timezone: version.timezone,
				dayEndsAt: version.dayEndsAt,
				limit: result.limit,
				actual: result.actual,
				...fields,
			});
		}
		this.counts.set(result.kind, tally);
	}

	private addDay(dayKey: string, outcome: RuleDay["outcome"]) {
		const known = this.dayOutcomes.get(dayKey);
		if (known === RuleOutcome.Violated) return;
		if (known === undefined || outcome !== RuleOutcome.Pass)
			this.dayOutcomes.set(dayKey, outcome);
	}

	days(): RuleDay[] {
		return Array.from(this.dayOutcomes, ([dayKey, outcome]) => ({
			dayKey,
			outcome,
		})).sort((a, b) => a.dayKey.localeCompare(b.dayKey));
	}

	result(): RuleCompliance {
		const clocks = [...this.clocks.values()].sort((a, b) =>
			clockKey(a).localeCompare(clockKey(b)),
		);
		return {
			tallies: Object.values(RiskRuleKind).flatMap((kind) => {
				const tally = this.counts.get(kind);
				return tally ? [tally] : [];
			}),
			violations: [...this.violations].sort(
				(a, b) =>
					b.at.localeCompare(a.at) || (b.tradeId ?? 0) - (a.tradeId ?? 0),
			),
			versions: [...this.versions].sort((a, b) => a - b),
			timezones: [...new Set(clocks.map(({ timeZone }) => timeZone))],
			clocks,
		};
	}
}

function checkTrades(
	history: ComplianceHistory,
	range: DateRange,
	tally: Tally,
	{ entered, closed }: SortedTrades,
) {
	let closedBefore = 0;
	for (const trade of entered) {
		while (
			closedBefore < closed.length &&
			realizedAt(closed[closedBefore]) < trade.entryDate
		)
			closedBefore += 1;
		const version = versionInEffect(history.versions, trade.entryDate);
		if (!version || !inRange(trade.entryDate, range)) continue;
		const { rules } = version;
		const streak = rules.cooldown?.afterLosses ?? 0;
		const context = {
			...emptyContext(history, version),
			recentClosed: closed
				.slice(Math.max(0, closedBefore - streak), closedBefore)
				.reverse()
				.map((item) => ({
					exitDate: item.exitDate?.toISOString() ?? null,
					netPnl: item.netPnl,
				})),
		};
		const entry: RuleEntry = {
			entryDate: trade.entryDate,
			plan: trade.plan,
			exit: null,
		};
		const fields = {
			at: trade.entryDate.toISOString(),
			dayKey: tradingDay(trade.entryDate, accountClock(version)),
			tradeId: trade.id,
			sourceTradeIds: [trade.id],
			imported: trade.imported,
		};
		for (const result of [
			tradeRiskAmount(rules, context, entry),
			tradeRiskPercent(rules, context, entry),
			cooldown(rules, context, entry),
		])
			tally.add(result, version, fields);
	}
}

type DayIndex = {
	keyOf: Map<ComplianceTrade, string>;
	days: Map<string, ComplianceTrade[]>;
};

type DayGroup = {
	version: RuleVersion;
	dayKey: string;
	at: Date;
	trades: ComplianceTrade[];
};

/** The trades must be sorted by event time, so each day lists them in order. */
function indexByDay(
	trades: ComplianceTrade[],
	clock: DayClock,
	eventAt: (trade: ComplianceTrade) => Date,
): DayIndex {
	const keyOf = new Map<ComplianceTrade, string>();
	const days = new Map<string, ComplianceTrade[]>();
	for (const trade of trades) {
		const key = tradingDay(eventAt(trade), clock);
		keyOf.set(trade, key);
		const day = days.get(key) ?? [];
		day.push(trade);
		days.set(key, day);
	}
	return { keyOf, days };
}

/**
 * When the end of the day changed after a version, else Infinity. Its last day
 * stops there, so later trades do not change a check made before the change.
 */
function dayChangeAfter(versions: RuleVersion[], version: RuleVersion) {
	const clock = accountClock(version);
	const changes = versions.filter((item) => {
		const next = accountClock(item);
		return (
			item.version > version.version &&
			!isSameClock(clock, next) &&
			(clock.dayEndsAt !== MIDNIGHT || next.dayEndsAt !== MIDNIGHT)
		);
	});
	return Math.min(...changes.map((item) => item.effectiveFrom.getTime()));
}

/** One group per day and per clock of the versions; the latest event of the day picks the version. */
function dayGroups(
	history: ComplianceHistory,
	range: DateRange,
	trades: ComplianceTrade[],
	eventAt: (trade: ComplianceTrade) => Date,
	isSet: (version: RuleVersion) => boolean,
) {
	const indexes = new Map<string, DayIndex>();
	const groups = new Map<string, DayGroup>();
	for (const trade of trades) {
		const at = eventAt(trade);
		if (!inRange(at, range)) continue;
		const version = versionInEffect(history.versions, at);
		if (!version || !isSet(version)) continue;
		const clock = accountClock(version);
		const clockId = clockKey(clock);
		const index = indexes.get(clockId) ?? indexByDay(trades, clock, eventAt);
		indexes.set(clockId, index);
		const dayKey = index.keyOf.get(trade) ?? "";
		groups.set(`${clockId}|${dayKey}`, {
			version,
			dayKey,
			at,
			trades: index.days.get(dayKey) ?? [],
		});
	}
	return [...groups.values()].map((group) => {
		const end = dayChangeAfter(history.versions, group.version);
		return {
			...group,
			trades: group.trades.filter((trade) => eventAt(trade).getTime() < end),
		};
	});
}

const entryAt = (trade: ComplianceTrade) => trade.entryDate;

function checkTradeCount(
	history: ComplianceHistory,
	range: DateRange,
	tally: Tally,
	entered: ComplianceTrade[],
) {
	const isSet = (version: RuleVersion) =>
		Boolean(version.rules.maxTradesPerDay);
	for (const group of dayGroups(history, range, entered, entryAt, isSet)) {
		const limit = group.version.rules.maxTradesPerDay ?? 0;
		const over = group.trades.slice(limit);
		tally.add(
			{
				kind: RiskRuleKind.DailyTradeCount,
				outcome: over.length ? RuleOutcome.Violated : RuleOutcome.Pass,
				limit,
				actual: group.trades.length,
				reason: null,
				until: null,
			},
			group.version,
			{
				at: group.at.toISOString(),
				dayKey: group.dayKey,
				tradeId: null,
				sourceTradeIds: over.map((trade) => trade.id),
				imported: over.some((trade) => trade.imported),
			},
		);
	}
}

/** One event per exit, so a partial exit counts on its own exit day. */
function exitEvents(trades: ComplianceTrade[]) {
	return trades
		.flatMap((trade) => {
			if (!trade.realizations) return isClosed(trade) ? [trade] : [];
			return trade.realizations.map((item) => ({
				...trade,
				exitDate: item.at,
				netPnl: item.amount,
			}));
		})
		.sort((a, b) => realizedAt(a).getTime() - realizedAt(b).getTime());
}

function checkDailyLoss(
	history: ComplianceHistory,
	range: DateRange,
	tally: Tally,
	closed: ComplianceTrade[],
) {
	const isSet = (version: RuleVersion) => Boolean(version.rules.dailyLoss);
	let balanceAt: ReturnType<typeof dayStartBalances> | undefined;
	for (const group of dayGroups(history, range, closed, realizedAt, isSet)) {
		const { version, dayKey, trades } = group;
		const isPercent =
			version.rules.dailyLoss?.unit === DailyLossUnit.BalancePercent;
		if (isPercent) balanceAt ??= dayStartBalances(history);
		const context = {
			...emptyContext(history, version),
			dayKey,
			realizedPnl: roundCents(
				trades.reduce((total, trade) => total + (trade.netPnl ?? 0), 0),
			),
			missingPnlCount: trades.filter((trade) => trade.netPnl === null).length,
			dayStartBalance:
				isPercent && balanceAt
					? balanceAt(tradingDayStart(dayKey, accountClock(version)))
					: null,
		};
		const result = dailyLoss(version.rules, context, {
			entryDate: group.at,
			plan: null,
			exit: null,
		});
		tally.add(result, version, {
			at: group.at.toISOString(),
			dayKey,
			tradeId: null,
			sourceTradeIds: [...new Set(trades.map((trade) => trade.id))],
			imported: trades.some((trade) => trade.imported),
		});
	}
}

/** Runs every check. `result` has the counts and the breaks, `days` the worst result of each day. */
export function checkRules(
	history: ComplianceHistory,
	range: DateRange,
): Tally {
	const tally = new Tally();
	if (history.versions.length === 0) return tally;
	const sorted = {
		entered: [...history.trades].sort(
			(a, b) => a.entryDate.getTime() - b.entryDate.getTime() || a.id - b.id,
		),
		closed: history.trades
			.filter(isClosed)
			.sort((a, b) => realizedAt(a).getTime() - realizedAt(b).getTime()),
	};
	checkTrades(history, range, tally, sorted);
	checkDailyLoss(history, range, tally, exitEvents(history.trades));
	checkTradeCount(history, range, tally, sorted.entered);
	return tally;
}

/** Retrospective: it reads the current trades with the version in effect at each event. */
export const evaluateCompliance = (
	history: ComplianceHistory,
	range: DateRange,
): RuleCompliance => checkRules(history, range).result();
