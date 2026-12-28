import { rangeLabel } from "./period-strip";
import type { Drawdown } from "./risk-metrics";
import { plural } from "./risk-rule-format";

/** The days of each fall, only when the largest in money and the largest in percent are not the same fall. */
export function twoFallsText(
	{ dollarDays, percentDays }: Drawdown,
	today: string,
) {
	if (!dollarDays || !percentDays) return null;
	if (dollarDays.from === percentDays.from && dollarDays.to === percentDays.to)
		return null;
	return {
		dollars: rangeLabel(dollarDays, today),
		percent: rangeLabel(percentDays, today),
	};
}

/** "1 trade has no exit time". Null when every trade has one. */
export const withoutExitText = (count: number) =>
	count > 0
		? `${plural(count, "trade has", "trades have")} no exit time`
		: null;
