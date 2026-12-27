import type { HabitRow } from "@/lib/habit-finding";
import { habitGroups, habitsOf, orderRows } from "@/lib/habits";
import { homeFindings } from "@/lib/home-findings";
import type { InsightTrade } from "@/lib/insight-groups";
import {
	DAY_ORDER_GROUPS,
	dayOrderGroups,
	SEQUENCE_GROUPS,
	sequenceGroups,
	WAIT_WINDOWS,
	waitGroups,
} from "@/lib/insights";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";
import { joinMistakes, MISTAKES } from "@/lib/trade";
import { UTC_DAY } from "@/lib/trading-day";
import { insightTrade } from "./insight-trade-fixture";

/** The same numbers from 0 to 1 on each run. */
export function randomFrom(seed: number) {
	let state = seed;
	return () => {
		state = (state * 48271) % 2147483647;
		return state / 2147483647;
	};
}

export type Random = () => number;

/** Loses 1R or wins 1R to 3R, with the same chance of both sides and with a size that varies. */
const evenResult = (random: Random) => {
	const size = 50 + 100 * random();
	return random() < 2 / 3 ? -size : size * (1 + 2 * random());
};

const DAY_MS = 24 * 60 * 60_000;
const START = Date.UTC(2026, 0, 5, 8);

/** A trader whose mistakes, strategies and broken rules have no link with the results. */
export function inventedTrader(
	count: number,
	random: Random,
	resultOf: (random: Random) => number = evenResult,
) {
	const ruleCheck = new Map<number, RuleOutcome>();
	const rates = MISTAKES.map(() => random() * 0.3);
	const trades: (InsightTrade & {
		setupId: number | null;
		mistake: string;
	})[] = [];
	for (let day = 0; trades.length < count; day++) {
		let entry = START + day * DAY_MS;
		const today = 1 + Math.floor(random() * 6);
		for (let i = 0; i < today && trades.length < count; i++) {
			const id: number = trades.length + 1;
			if (random() < 0.2) ruleCheck.set(id, RuleOutcome.Violated);
			trades.push({
				...insightTrade(id, new Date(entry).toISOString(), resultOf(random)),
				setupId: random() < 0.3 ? null : 1,
				mistake: joinMistakes(MISTAKES.filter((_, m) => random() < rates[m])),
			});
			entry += (35 + random() * 120) * 60_000;
		}
	}
	return trades.map((trade) => ({
		...trade,
		habits: habitsOf(trade, { ruleCheck, usesStrategies: true }),
	}));
}

type Trader = ReturnType<typeof inventedTrader>;

/** The rows of Habits, in the shape of the server. */
export function habitRowsOf(trades: Trader) {
	const sequence = sequenceGroups(trades);
	const place = dayOrderGroups(trades, UTC_DAY);
	const wait = waitGroups(trades);
	return {
		habits: habitGroups(trades),
		sequence: orderRows(trades, SEQUENCE_GROUPS, ({ id }) => sequence(id)),
		dayOrder: orderRows(trades, DAY_ORDER_GROUPS, ({ id }) => place(id)),
		waits: orderRows(
			trades,
			WAIT_WINDOWS.map(({ group }) => group),
			({ id }) => wait(id),
		),
		usualRisk: 100,
	} satisfies Record<string, HabitRow[] | number>;
}

export const findingsOf = (trades: Trader) =>
	homeFindings(habitRowsOf(trades), {});

/** The share of traders without a habit who get a finding. */
export function falseFindings(
	{ traders, count, seed }: { traders: number; count: number; seed: number },
	resultOf?: (random: Random) => number,
) {
	const random = randomFrom(seed);
	let found = 0;
	for (let i = 0; i < traders; i++)
		if (findingsOf(inventedTrader(count, random, resultOf)).length) found += 1;
	return found / traders;
}
