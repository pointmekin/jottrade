import { type PlaybookCriterion, PlaybookCriterionKind } from "./playbook";
import type { RiskRules } from "./risk-rules";
import { TradeConfidence, TradeSide } from "./trade";
import { TagColor } from "./trade-tag";

/** Everything in this file is invented. No trade, price or note is from a real person. */

export const SAMPLE_ACCOUNT_NAME = "Sample";
export const SAMPLE_CURRENCY = "USD";
export const SAMPLE_DEPOSIT = "10000";
/** The account starts on this weekday, counted back from today. */
export const SAMPLE_START = 43;
/** The day with the finished review. The trades after it wait in Catch up. */
export const SAMPLE_REVIEW_DAY = 3;

export const SampleSetup = {
	Breakout: "breakout",
	Pullback: "pullback",
} as const;
export type SampleSetup = (typeof SampleSetup)[keyof typeof SampleSetup];

type SampleStrategy = {
	name: string;
	description: string;
	criteria: PlaybookCriterion[];
	riskGuidance: string;
};

const required = (
	id: string,
	text: string,
	kind: PlaybookCriterionKind = PlaybookCriterionKind.Entry,
): PlaybookCriterion => ({ id, kind, text, required: true });

export const SAMPLE_STRATEGIES: Record<SampleSetup, SampleStrategy> = {
	[SampleSetup.Breakout]: {
		name: "Morning breakout",
		description: "The first clean break of the range of the night.",
		criteria: [
			required("sample-range", "The range of the night is clear."),
			required("sample-close", "A 15-minute candle closes outside the range."),
			required(
				"sample-back",
				"The price closes back inside the range.",
				PlaybookCriterionKind.Invalidation,
			),
		],
		riskGuidance: "Risk 1% or less. One try for each side.",
	},
	[SampleSetup.Pullback]: {
		name: "Trend pullback",
		description: "Join a trend after the price comes back to the average.",
		criteria: [
			required("sample-trend", "The 4-hour trend is clear."),
			required("sample-touch", "The price touches the average and turns."),
			required(
				"sample-break",
				"The price breaks the last low or high of the trend.",
				PlaybookCriterionKind.Invalidation,
			),
		],
		riskGuidance: "Risk 1% or less. The target is twice the risk.",
	},
};

export const SAMPLE_TAGS = [
	{ name: "A+ setup", color: TagColor.Teal },
	{ name: "News", color: TagColor.Blue },
] as const;
type SampleTag = (typeof SAMPLE_TAGS)[number]["name"];

export const SAMPLE_RULES: RiskRules = {
	v: 1,
	maxTradeRiskPercent: "1",
	maxTradesPerDay: 3,
};

export const SAMPLE_REVIEW = {
	intent: "Take only the breakout, and stop after two losses.",
	execution:
		"The first trade followed the plan. I took the second one without a setup, because I wanted the loss back.",
	lesson: "After a loss I look for a trade that is not there.",
	nextAction: "After a loss, wait 30 minutes before the next trade.",
	notes: "",
	commitmentReflection: "",
};

export type SampleTrade = {
	/** The weekday of the entry, counted back from today. 1 is the last weekday before today. */
	ago: number;
	at: string;
	minutes: number;
	symbol: string;
	side: TradeSide;
	entry: number;
	/** The distance to the stop, in price. */
	stop: number;
	/** The result in units of the risk. Null while the trade is open. */
	r: number | null;
	setup: SampleSetup | null;
	/** The part of the balance at risk, in percent. */
	risk?: number;
	brokePlan?: boolean;
	mistake?: string;
	tags?: SampleTag[];
	note?: string;
	rating?: number;
	confidence?: TradeConfidence;
};

type Details = Partial<
	Omit<SampleTrade, "ago" | "at" | "minutes" | "symbol" | "side" | "r">
>;

/** The digits of a price and the usual distance to the stop. */
export const SAMPLE_SYMBOLS: Record<string, { digits: number; stop: number }> =
	{
		XAUUSD: { digits: 2, stop: 8 },
		EURUSD: { digits: 5, stop: 0.002 },
		GBPUSD: { digits: 5, stop: 0.0025 },
		USDJPY: { digits: 3, stop: 0.3 },
	};

const { Long, Short } = TradeSide;
const { High, Medium, Low } = TradeConfidence;
const { Breakout, Pullback } = SampleSetup;

const trade = (
	ago: number,
	at: string,
	minutes: number,
	symbol: string,
	side: TradeSide,
	entry: number,
	r: number | null,
	setup: SampleSetup | null,
	details: Details = {},
): SampleTrade => ({
	ago,
	at,
	minutes,
	symbol,
	side,
	entry,
	stop: SAMPLE_SYMBOLS[symbol].stop,
	r,
	setup,
	...details,
});

const APLUS: Details = { tags: ["A+ setup"], confidence: High, rating: 9 };
const REVENGE: Details = {
	mistake: "Revenge Trading",
	confidence: Low,
	rating: 2,
};

/** From the oldest to the newest. */
export const SAMPLE_TRADES: SampleTrade[] = [
	trade(42, "09:20", 85, "XAUUSD", Long, 3962.4, 1.9, Breakout, {
		...APLUS,
		note: "Clean break. I waited for the close and let it run to the target.",
	}),
	trade(41, "10:05", 40, "EURUSD", Short, 1.1642, -1, Pullback),
	trade(40, "09:35", 120, "XAUUSD", Long, 3978.1, 1.2, Breakout, {
		rating: 7,
	}),
	trade(39, "14:10", 55, "GBPUSD", Long, 1.3318, 0.6, Pullback, {
		mistake: "Early Exit",
		note: "Closed too soon. The target came 20 minutes later.",
		rating: 5,
	}),
	trade(37, "09:15", 30, "XAUUSD", Short, 3991.6, -1, Breakout, {
		confidence: Medium,
	}),
	trade(37, "10:02", 25, "XAUUSD", Long, 3999.3, -1, null, {
		...REVENGE,
		risk: 1.8,
		note: "I wanted the loss back. There was no setup.",
	}),
	trade(36, "15:30", 95, "USDJPY", Long, 151.42, 1.7, Pullback, APLUS),
	trade(35, "09:50", 70, "EURUSD", Long, 1.1587, 0.9, Breakout),
	trade(34, "13:45", 150, "XAUUSD", Long, 4004.8, 2.1, Pullback, {
		...APLUS,
		note: "The trend was clear and the pullback was slow. More of these.",
	}),
	trade(32, "09:25", 35, "GBPUSD", Short, 1.3274, -1, Breakout),
	trade(32, "14:40", 60, "XAUUSD", Long, 4012.5, 1.1, Pullback, { rating: 8 }),
	trade(31, "10:15", 45, "USDJPY", Short, 152.08, -0.5, null, {
		mistake: "FOMO",
		rating: 3,
		note: "It was already moving. I was late.",
	}),
	trade(30, "09:40", 110, "XAUUSD", Long, 4021.7, 1.8, Breakout, APLUS),
	trade(29, "14:20", 50, "EURUSD", Short, 1.1561, 0.8, Pullback),
	trade(27, "09:30", 20, "XAUUSD", Long, 4038.2, -1, Breakout, {
		tags: ["News"],
		note: "Stopped out by the news. I did not look at the calendar.",
		rating: 4,
	}),
	trade(27, "10:00", 25, "XAUUSD", Short, 4029.5, -1, null, {
		...REVENGE,
		risk: 1.6,
	}),
	trade(27, "11:10", 65, "GBPUSD", Long, 1.3229, 0.4, Pullback),
	trade(27, "15:05", 40, "USDJPY", Long, 153.11, -1, null, {
		mistake: "FOMO",
		rating: 2,
		note: "The fourth trade of the day. My limit is three.",
	}),
	trade(25, "09:20", 130, "XAUUSD", Long, 4015.9, 2, Breakout, APLUS),
	trade(24, "14:30", 75, "EURUSD", Long, 1.1534, 1.3, Pullback, {
		rating: 8,
	}),
	trade(23, "09:55", 45, "GBPUSD", Short, 1.3197, -1, Breakout, {
		brokePlan: true,
		mistake: "Chased",
		note: "I did not wait for the close outside the range.",
		rating: 3,
	}),
	trade(22, "13:50", 100, "XAUUSD", Long, 4044.6, 1.5, Pullback),
	trade(20, "09:10", 80, "USDJPY", Long, 154.26, 1.1, Breakout, { rating: 7 }),
	trade(19, "10:25", 35, "XAUUSD", Short, 4061.3, -1, Breakout),
	trade(19, "14:15", 90, "XAUUSD", Long, 4053.8, 1.9, Pullback, {
		...APLUS,
		note: "I waited two hours after the loss. That helped.",
	}),
	trade(18, "09:45", 55, "EURUSD", Short, 1.1609, 0.7, Breakout, {
		mistake: "Early Exit",
		rating: 6,
	}),
	trade(17, "15:20", 45, "GBPUSD", Long, 1.3246, -1, Pullback, {
		tags: ["News"],
	}),
	trade(15, "09:30", 115, "XAUUSD", Long, 4070.2, 1.6, Breakout, {
		rating: 8,
	}),
	trade(14, "13:40", 60, "USDJPY", Short, 155.04, -1.4, Pullback, {
		brokePlan: true,
		mistake: "Moved Stop Loss",
		note: "I moved the stop and lost more than I planned.",
		rating: 2,
	}),
	trade(13, "09:20", 95, "XAUUSD", Long, 4078.9, 1.4, Breakout),
	trade(11, "10:10", 50, "EURUSD", Long, 1.1652, 1, Pullback, { rating: 7 }),
	trade(10, "14:35", 85, "XAUUSD", Long, 4091.4, 1.8, Pullback, APLUS),
	trade(8, "09:15", 30, "GBPUSD", Short, 1.3311, -1, Breakout),
	trade(7, "13:55", 120, "XAUUSD", Long, 4102.7, 1.2, Pullback, { rating: 8 }),
	trade(5, "09:40", 65, "EURUSD", Long, 1.1688, 0.9, Breakout),
	trade(3, "09:25", 45, "XAUUSD", Short, 4119.5, -1, Breakout, {
		confidence: Medium,
		rating: 7,
		note: "A good entry. The range did not hold.",
	}),
	trade(3, "10:20", 30, "XAUUSD", Long, 4127.8, -1, null, {
		...REVENGE,
		note: "The same mistake as last month.",
	}),
	trade(2, "09:35", 90, "XAUUSD", Long, 4110.6, 1.7, Breakout),
	trade(2, "14:25", 40, "GBPUSD", Long, 1.3352, -1, Pullback),
	trade(1, "09:20", 60, "EURUSD", Short, 1.1671, 1.1, Breakout),
	trade(1, "11:05", 35, "USDJPY", Long, 155.62, 0.5, Pullback),
	trade(1, "14:50", 0, "XAUUSD", Long, 4122.3, null, Pullback, {
		note: "The trend is still up. The stop is under the last low.",
	}),
];
