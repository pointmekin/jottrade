export const MetricVariant = {
	Cell: "cell",
	Card: "card",
	Compact: "compact",
} as const;

export type MetricVariant = (typeof MetricVariant)[keyof typeof MetricVariant];

export const MetricTone = {
	Neutral: "neutral",
	Positive: "positive",
	Negative: "negative",
} as const;

export type MetricTone = (typeof MetricTone)[keyof typeof MetricTone];

export const UNAVAILABLE = "—";

export const METRIC_TONE_CLASS: Record<MetricTone, string> = {
	[MetricTone.Neutral]: "",
	[MetricTone.Positive]: "text-success",
	[MetricTone.Negative]: "text-destructive",
};

/** A result that rounds to zero is neither a gain nor a loss. */
export function toneOf(value: number | null): MetricTone {
	if (value === null || Math.abs(value) < 0.005) return MetricTone.Neutral;
	return value > 0 ? MetricTone.Positive : MetricTone.Negative;
}
