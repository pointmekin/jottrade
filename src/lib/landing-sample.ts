import type { DailyResults } from "./calendar-days";
import { roundCents } from "./currency";
import { groupBy } from "./group-by";
import { type HabitTrade, resultWithout } from "./insights";
import { addDays, type DayRange } from "./period-strip";
import { TradeSide } from "./trade";

/**
 * One invented trader for the landing page. Every picture there reads these trades, so a figure in
 * one section agrees with the same figure in another.
 */
export const SAMPLE_DAYS: DayRange = { from: "2026-07-01", to: "2026-12-24" };
export const SAMPLE_TODAY = SAMPLE_DAYS.to;
const SAMPLE_RISK = 120;

export const SampleStrategy = {
	London: "London breakout",
	NewYork: "New York retest",
	Range: "Range fade",
} as const;

type SampleStrategy = (typeof SampleStrategy)[keyof typeof SampleStrategy];

export type SampleTrade = HabitTrade & { strategy: SampleStrategy };

export type ListedTrade = {
	day: string;
	time: string;
	symbol: string;
	side: TradeSide;
	strategy?: SampleStrategy;
	mistake?: string;
	note?: string;
	r: number;
	netPnl: number;
};

/** The last days of the sample, as the trade list shows them. */
export const LAST_TRADES: ListedTrade[] = [
	{
		day: "2026-12-24",
		time: "20:34",
		symbol: "BTCUSD",
		side: TradeSide.Short,
		strategy: SampleStrategy.NewYork,
		r: -1.2,
		netPnl: -152.07,
	},
	{
		day: "2026-12-24",
		time: "17:30",
		symbol: "XAUUSD",
		side: TradeSide.Short,
		strategy: SampleStrategy.London,
		note: "Textbook. London swept the low, then went.",
		r: 1.8,
		netPnl: 190.85,
	},
	{
		day: "2026-12-23",
		time: "16:29",
		symbol: "BTCUSD",
		side: TradeSide.Long,
		strategy: SampleStrategy.NewYork,
		mistake: "Chased",
		note: "Saw it run and jumped in. Never again.",
		r: -1,
		netPnl: -122.21,
	},
	{
		day: "2026-12-23",
		time: "15:25",
		symbol: "USTEC",
		side: TradeSide.Short,
		strategy: SampleStrategy.London,
		r: 2.5,
		netPnl: 384.98,
	},
	{
		day: "2026-12-22",
		time: "20:44",
		symbol: "XAUUSD",
		side: TradeSide.Long,
		strategy: SampleStrategy.NewYork,
		note: "Held to target. The stop never came close.",
		r: 0.9,
		netPnl: 121.07,
	},
	{
		day: "2026-12-21",
		time: "08:59",
		symbol: "USTEC",
		side: TradeSide.Short,
		strategy: SampleStrategy.Range,
		note: "Entered before the close of the candle.",
		r: -0.6,
		netPnl: -68.84,
	},
	{
		day: "2026-12-21",
		time: "08:05",
		symbol: "EURUSD",
		side: TradeSide.Long,
		strategy: SampleStrategy.Range,
		r: 0.7,
		netPnl: 88.61,
	},
];

/** The same numbers on each load, in the browser and in the build. */
function numbersFrom(seed: number) {
	let state = seed;
	return () => {
		state = (state * 48_271) % 2_147_483_647;
		return state / 2_147_483_647;
	};
}

type Pace = { share: number; won: number };
const HABIT_PACE: (Pace & { name: string })[] = [
	{ name: "Chased", share: 0.15, won: 0.26 },
	{ name: "Revenge trading", share: 0.13, won: 0.26 },
	{ name: "Moved stop", share: 0.13, won: 0.36 },
];
const PLANNED_WON = 0.55;
const STRATEGIES = Object.values(SampleStrategy);

function habitAt(draw: number) {
	let end = 0;
	for (const habit of HABIT_PACE) {
		end += habit.share;
		if (draw < end) return habit;
	}
}

function tradesOf(day: string, next: () => number): SampleTrade[] {
	const count = Math.floor(next() * 3.1);
	return Array.from({ length: count }, () => {
		const habit = habitAt(next());
		const isWon = next() < (habit?.won ?? PLANNED_WON);
		// A moved stop loses more than the plan allowed.
		const loss = habit?.name === "Moved stop" ? 1.1 : 0.55;
		const r = isWon ? 0.5 + next() * 1.5 : -(loss + next() * 0.5);
		return {
			day,
			netPnl: roundCents(r * SAMPLE_RISK),
			habits: habit ? [habit.name] : [],
			strategy: STRATEGIES[Math.floor(next() * STRATEGIES.length)],
		};
	});
}

function allTrades(): SampleTrade[] {
	const next = numbersFrom(21_888);
	const firstListed = LAST_TRADES[LAST_TRADES.length - 1].day;
	const trades: SampleTrade[] = [];
	for (let day = SAMPLE_DAYS.from; day < firstListed; day = addDays(day, 1)) {
		const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
		if (weekday !== 0 && weekday !== 6) trades.push(...tradesOf(day, next));
	}
	const listed = LAST_TRADES.map(
		({ day, netPnl, mistake, strategy = SampleStrategy.Range }) => ({
			day,
			netPnl,
			strategy,
			habits: mistake ? [mistake] : [],
		}),
	);
	return [...trades, ...listed];
}

export const SAMPLE_TRADES = allTrades();

export const sumOf = (trades: { netPnl: number }[]) =>
	roundCents(trades.reduce((sum, { netPnl }) => sum + netPnl, 0));

export const tradesIn = ({ from, to }: DayRange) =>
	SAMPLE_TRADES.filter(({ day }) => day >= from && day <= to);

export const SAMPLE_RESULTS: DailyResults = Object.fromEntries(
	[...groupBy(SAMPLE_TRADES, ({ day }) => day)].map(([day, trades]) => [
		day,
		{ tradeCount: trades.length, netPnl: sumOf(trades) },
	]),
);

/** The habits from the most expensive to the least. */
export const SAMPLE_HABITS = HABIT_PACE.map(({ name }) => {
	const trades = SAMPLE_TRADES.filter(({ habits }) => habits.includes(name));
	return { name, count: trades.length, total: sumOf(trades) };
}).sort((a, b) => a.total - b.total);

export const withoutHabits = (chosen: string[]) =>
	resultWithout(SAMPLE_TRADES, chosen);
