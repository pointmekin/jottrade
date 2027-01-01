import type { PnlCalculationSnapshot } from "./pnl-context";
import type { StoredRuleCheck } from "./risk-rule-evaluation";
import type { TradeOutcome } from "./trade-outcome";
import type { InitialRiskSnapshot, RiskCorrection } from "./trade-risk-schema";
import type { TradeTag } from "./trade-tag";

export const TradeStatus = {
	Open: "OPEN",
	Closed: "CLOSED",
	Pending: "PENDING",
} as const;

export type TradeStatus = (typeof TradeStatus)[keyof typeof TradeStatus];

export const TradeSide = {
	Long: "LONG",
	Short: "SHORT",
} as const;

export type TradeSide = (typeof TradeSide)[keyof typeof TradeSide];

export const TRADE_STATUS_LABEL: Record<TradeStatus, string> = {
	[TradeStatus.Open]: "Open",
	[TradeStatus.Closed]: "Closed",
	[TradeStatus.Pending]: "Pending",
};

export const TRADE_SIDE_LABEL: Record<TradeSide, string> = {
	[TradeSide.Long]: "Long",
	[TradeSide.Short]: "Short",
};

export const TradeConfidence = {
	High: "HIGH",
	Medium: "MEDIUM",
	Low: "LOW",
} as const;

export type TradeConfidence =
	(typeof TradeConfidence)[keyof typeof TradeConfidence];

export const TRADE_CONFIDENCE_LABEL: Record<TradeConfidence, string> = {
	[TradeConfidence.High]: "High",
	[TradeConfidence.Medium]: "Medium",
	[TradeConfidence.Low]: "Low",
};

/** The name of a confidence level in an address, which can hold any text. */
export const confidenceLabel = (value: string) =>
	TRADE_CONFIDENCE_LABEL[value as TradeConfidence] ?? value;

export const EARLY_EXIT = "Early Exit";

const MISTAKE_NAMES = [
	["FOMO", "FOMO"],
	["Chased", "Chased"],
	["Revenge Trading", "Revenge trading"],
	["Oversize Position", "Oversized"],
	["Averaged down", "Averaged down"],
	[EARLY_EXIT, "Early exit"],
	["Late Exit", "Late exit"],
	["No Trading Plan", "No trading plan"],
	["Moved Stop Loss", "Moved stop"],
] as const;

/** What each mistake means, for a trader who does not know the word. */
const MEANING_OF_MISTAKE: Record<string, string> = {
	FOMO: "You entered because you were afraid to miss the move.",
	Chased: "You entered after the price had already moved away.",
	"Revenge trading": "You traded to win back a loss.",
	Oversized: "The size was larger than your plan.",
	"Averaged down": "You added to a losing trade.",
	"Early exit": "You closed before your plan said so.",
	"Late exit": "You stayed after your plan said to close.",
	"No trading plan": "You had no reason or plan before the entry.",
	"Moved stop": "You moved the stop to avoid the loss.",
} satisfies Record<(typeof MISTAKE_NAMES)[number][1], string>;

/** The words in `trades.mistake`. A stored value never changes; `mistakeLabel` gives its name. */
export const MISTAKES: string[] = MISTAKE_NAMES.map(([value]) => value);

/** The old form stored this value for "None". */
const NO_MISTAKE = "__none__";

const MISTAKE_SEPARATOR = ",";

/** The mistakes in `trades.mistake`. The filter in an address separates them in the same way. */
export const mistakesOf = (value: string | null | undefined): string[] => [
	...new Set(
		(value ?? "")
			.split(MISTAKE_SEPARATOR)
			.map((word) => word.trim())
			.filter((word) => word && word !== NO_MISTAKE),
	),
];

export const joinMistakes = (mistakes: string[]) =>
	mistakes.join(MISTAKE_SEPARATOR);

/** An import can hold the value or the name in other letters. */
const NAME_OF_MISTAKE = new Map(
	MISTAKE_NAMES.flatMap(([value, name]) => [
		[value.toLowerCase(), name],
		[name.toLowerCase(), name],
	]),
);

/** The name of a mistake on every page. A word that is not on the list keeps its letters, after a capital. */
export const mistakeLabel = (value: string) =>
	NAME_OF_MISTAKE.get(value.toLowerCase()) ??
	value.charAt(0).toUpperCase() + value.slice(1);

/** The names of all the mistakes of a trade, or an empty text. */
export const mistakesText = (value: string | null | undefined) =>
	mistakesOf(value).map(mistakeLabel).join(", ");

/** The same mistake, also when an import wrote it in other words. */
export const isSameMistake = (a: string, b: string) =>
	mistakeLabel(a) === mistakeLabel(b);

export const MAX_EXECUTION_RATING = 10;

/** Undefined for a word that is not on the list. */
export const mistakeMeaning = (value: string): string | undefined =>
	MEANING_OF_MISTAKE[mistakeLabel(value)];

export type Trade = {
	id: number;
	portfolioId?: number;
	editRevision?: number;
	executionCount?: number;
	groupedIntoId?: number | null;
	closedQuantity?: string | null;
	importHash?: string | null;
	initialStopPrice?: string | null;
	initialTargetPrice?: string | null;
	initialRiskAmount?: string | null;
	initialRiskPercent?: string | null;
	initialRiskSnapshot?: InitialRiskSnapshot | null;
	managementStopPrice?: string | null;
	riskCorrectionHistory?: RiskCorrection[] | null;
	ruleCheck?: StoredRuleCheck | null;
	exitQuoteToAccountRate?: string | null;
	pnlCalculationSnapshot?: PnlCalculationSnapshot | null;
	brokerSource?: string | null;
	brokerTicket?: string | null;
	brokerProfit?: string | null;
	brokerCommission?: string | null;
	brokerSwap?: string | null;
	symbol: string;
	side: TradeSide;
	status: TradeStatus | null;
	entryDate: Date;
	exitDate: Date | null;
	entryPrice: string | null;
	targetPrice?: string | null;
	exitPrice: string | null;
	quantity: string | null;
	netPnl: string | null;
	/** Only in the list. */
	outcome?: TradeOutcome;
	returnPercent: string | null;
	fees?: string | null;
	confidence?: TradeConfidence | null;
	/** Read it with `mistakesOf`: a trade can have several. */
	mistake?: string | null;
	/** 0 to 10. Null when the trader did not rate it, which is not a zero. */
	executionRating?: number | null;
	isRatedAfterExit?: boolean | null;
	setupId?: number | null;
	notes?: string | null;
	annotationRevision?: number;
	reviewedAt?: Date | null;
	/** Only in the list. False when the execution changed after the review. */
	isReviewed?: boolean;
	reviewedExecutionFingerprint?: string | null;
	screenshots?: string[] | null;
	tags?: TradeTag[];
	strategyName?: string | null;
	/** What an open trade was worth at the last broker sync. It is not a result yet. */
	floatingResult?: string | null;
};
