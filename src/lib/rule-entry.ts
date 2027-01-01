import { newPosition } from "./open-positions";
import { calculateManualPnl } from "./pnl-context";
import type { RuleEntry } from "./risk-rule-evaluation";
import type { TradeCaptureValues } from "./trade-capture";
import { calculateInitialRisk, isPositive } from "./trade-risk";
import type { RiskPlan } from "./trade-risk-schema";

/** Builds the entry from form values with ISO dates, with the same plan and P&L as `createTrade`. */
export function ruleEntryOf(
	values: TradeCaptureValues,
	accountCurrency: string,
): RuleEntry {
	let plan: RiskPlan | null = null;
	try {
		plan = calculateInitialRisk({ ...values, accountCurrency });
	} catch {
		plan = null;
	}
	const entry = {
		entryDate: new Date(values.entryDate),
		plan,
		position: newPosition(values),
		isIncomplete:
			!isPositive(Number(values.entryPrice)) ||
			!isPositive(Number(values.quantity)),
	};
	if (!values.exitPrice) return { ...entry, exit: null };
	let netPnl: number | null = null;
	try {
		netPnl = Number(
			calculateManualPnl({
				...values,
				exitPrice: values.exitPrice,
				accountCurrency,
			}).netPnl,
		);
	} catch {
		netPnl = null;
	}
	const at = values.exitDate ? new Date(values.exitDate) : entry.entryDate;
	return { ...entry, exit: { at, netPnl } };
}
