import { RiskRuleKind } from "./risk-rule-evaluation";

export const RULE_LABEL: Record<RiskRuleKind, string> = {
	[RiskRuleKind.RequiredStop]: "Required stop",
	[RiskRuleKind.TradeRiskAmount]: "Risk per trade",
	[RiskRuleKind.TradeRiskPercent]: "Risk % per trade",
	[RiskRuleKind.DailyLoss]: "Daily loss",
	[RiskRuleKind.DailyTradeCount]: "Trades per day",
	[RiskRuleKind.Cooldown]: "Cooldown",
	[RiskRuleKind.LosingAdd]: "No adds to a losing trade",
	[RiskRuleKind.OpenPositions]: "Open positions per symbol",
};

const DAY_FORMAT = new Intl.DateTimeFormat("en-GB", {
	timeZone: "UTC",
	weekday: "short",
	day: "numeric",
	month: "short",
});

/** A day key is a civil date, so it formats in UTC to keep the same date. */
export const formatRuleDay = (dayKey: string) =>
	DAY_FORMAT.format(new Date(`${dayKey}T00:00:00Z`));

export const formatRuleTime = (iso: string, timeZone: string) =>
	new Intl.DateTimeFormat("en-GB", {
		timeZone,
		hour: "2-digit",
		minute: "2-digit",
	}).format(new Date(iso));

const PRICE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 10 });

/** The two prices of an add: the entry, and the average of what was open. */
export const addPricesText = ({
	actual,
	limit,
}: {
	actual: number | null;
	limit: number | null;
}) => `entry ${PRICE.format(actual ?? 0)}, average ${PRICE.format(limit ?? 0)}`;

export const plural = (count: number, word: string, words = `${word}s`) =>
	`${count} ${count === 1 ? word : words}`;

export const versionsText = (versions: number[]) =>
	versions.map((version) => `v${version}`).join(", ") || "No versions used";
