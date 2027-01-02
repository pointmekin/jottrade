import { type FormatMoney, roundCents } from "./currency";
import type { HomeToday } from "./home-today";
import { overallRoom } from "./prop-limits";
import { RuleOutcome } from "./risk-rule-evaluation";
import { warningsOf } from "./today-text";

export type AccountToday = { id: number; name: string; today: HomeToday };

/** Less than this part of a limit is left: the trader must know which account it is. */
const NEAR_SHARE = 0.25;

function nearText(
	room: number,
	limit: number | null,
	name: string,
	currency: string,
	formatMoney: FormatMoney,
) {
	if (limit === null || room <= 0 || room > limit * NEAR_SHARE) return [];
	return [`${formatMoney(room, currency)} left before its ${name}.`];
}

function nearLimits(
	{ rules, overall }: HomeToday,
	currency: string,
	formatMoney: FormatMoney,
) {
	const daily = rules?.dailyLoss;
	const total = overall && overallRoom(overall);
	// The challenge is over, so any room left today would say the opposite.
	if (total?.kind === "reached") return [];
	return [
		...(daily?.outcome === RuleOutcome.Pass &&
		daily.limit !== null &&
		daily.actual !== null
			? nearText(
					roundCents(daily.limit - daily.actual),
					daily.limit,
					"daily limit",
					currency,
					formatMoney,
				)
			: []),
		...(overall && total?.kind === "room"
			? nearText(
					total.room,
					overall.lossLimit,
					"overall loss limit",
					currency,
					formatMoney,
				)
			: []),
	];
}

/** "Prop 100K: Daily loss limit reached.", one line for each account that is at a limit or near it. */
export const limitLines = (
	accounts: AccountToday[],
	currency: string,
	now: number,
	formatMoney: FormatMoney,
) =>
	accounts.flatMap(({ id, name, today }) => {
		const lines = [
			...warningsOf(today, now),
			...nearLimits(today, currency, formatMoney),
		];
		return lines.length ? [{ id, text: `${name}: ${lines.join(" ")}` }] : [];
	});

export const todayResult = ({
	closed,
	open,
}: Pick<HomeToday, "closed" | "open">) =>
	roundCents(closed.result + open.result);

/** The results of today together. The limits stay with their account, so they are not in it. */
export function addTodays(accounts: AccountToday[]) {
	const todays = accounts.map(({ today }) => today);
	const sumOf = (read: (today: HomeToday) => number) =>
		todays.reduce((sum, today) => sum + read(today), 0);
	const readTimes = todays
		.flatMap(({ open }) => open.readAt ?? [])
		.sort((a, b) => Date.parse(a) - Date.parse(b));
	return {
		closed: {
			result: roundCents(sumOf(({ closed }) => closed.result)),
			missingCount: sumOf(({ closed }) => closed.missingCount),
			count: sumOf(({ closed }) => closed.count),
		},
		open: {
			result: roundCents(sumOf(({ open }) => open.result)),
			count: sumOf(({ open }) => open.count),
			pricedCount: sumOf(({ open }) => open.pricedCount),
			readAt: readTimes[0] ?? null,
		},
	};
}
