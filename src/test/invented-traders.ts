import { isFinding } from "@/lib/habit-finding";
import { habitGroups, habitsOf, orderRows } from "@/lib/habits";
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
function randomFrom(seed: number) {
	let state = seed;
	return () => {
		state = (state * 48271) % 2147483647;
		return state / 2147483647;
	};
}

type Random = () => number;

/** Loses 1R or wins 1R to 3R, with the same chance of both sides and with a size that varies. */
const evenResult = (random: Random) => {
	const size = 50 + 100 * random();
	return random() < 2 / 3 ? -size : size * (1 + 2 * random());
};

const DAY_MS = 24 * 60 * 60_000;
const START = Date.UTC(2026, 0, 5, 8);

/** A trader whose mistakes, strategies and broken rules have no link with the results. */
function inventedTrader(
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

/** Every row of Habits. Home and "What if you had skipped" show some of them. */
function habitRowsOf(trades: Trader) {
	const sequence = sequenceGroups(trades);
	const place = dayOrderGroups(trades, UTC_DAY);
	const wait = waitGroups(trades);
	const waits = WAIT_WINDOWS.map(({ group }) => group);
	return [
		...habitGroups(trades),
		...orderRows(trades, SEQUENCE_GROUPS, ({ id }) => sequence(id)),
		...orderRows(trades, DAY_ORDER_GROUPS, ({ id }) => place(id)),
		...orderRows(trades, waits, ({ id }) => wait(id)),
	];
}

/** The share of traders without a habit who get a finding on a page. */
export function falseFindings(
	{ traders, count, seed }: { traders: number; count: number; seed: number },
	resultOf?: (random: Random) => number,
) {
	const random = randomFrom(seed);
	let found = 0;
	for (let i = 0; i < traders; i++)
		if (habitRowsOf(inventedTrader(count, random, resultOf)).some(isFinding))
			found += 1;
	return found / traders;
}
