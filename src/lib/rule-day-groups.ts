import type { DateRange } from "./analytics";
import type {
	ComplianceHistory,
	ComplianceTrade,
} from "./risk-rule-compliance";
import { type RuleVersion, versionInEffect } from "./risk-rule-evaluation";
import {
	accountClock,
	clockKey,
	type DayClock,
	isSameClock,
	MIDNIGHT,
	tradingDay,
} from "./trading-day";

export const inRange = (date: Date, { from, to }: DateRange) =>
	(!from || date >= from) && (!to || date <= to);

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
export function dayGroups(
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
