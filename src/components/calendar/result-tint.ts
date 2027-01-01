import { tintPercent } from "@/lib/calendar-days";
import { MetricTone, toneOf } from "@/lib/metric";

const TINT_COLOR = {
	[MetricTone.Positive]: "var(--success)",
	[MetricTone.Negative]: "var(--destructive)",
};

/** The fill of a day or a month with a result. Without the largest one, each has the same strength. */
export function resultTint(value: number, largest: number | null) {
	const tone = toneOf(value);
	if (tone === MetricTone.Neutral) return undefined;
	return `color-mix(in srgb, ${TINT_COLOR[tone]} ${tintPercent(value, largest)}%, var(--background))`;
}
