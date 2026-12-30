import { Link } from "@tanstack/react-router";
import { AddToReviewButton } from "@/components/dashboard/add-to-review-button";
import type { BarRow } from "@/components/insights/bar-table";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import type { FormatMoney } from "@/lib/currency";
import { isFinding } from "@/lib/habit-finding";
import {
	averageRText,
	PLAIN_ACTION_CLASS,
	ROW_ACTION_CLASS,
} from "@/lib/insight-text";
import type { ScopeSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";
import type { RuleSuggestion } from "@/lib/rule-suggestion";

function findingText(row: BarRow, currency: string, formatMoney: FormatMoney) {
	const average =
		typeof row.avgR === "number" ? `, average ${averageRText(row.avgR)}` : "";
	return `${row.name}: ${plural(row.count, "trade")}${average}, result ${formatMoney(row.totalPnl, currency, { signed: true })}.`;
}

/** What to do about a finding: a rule when one can check it, else a line in the next review. */
export function HabitAction({
	row,
	rule,
	search,
	isPlain = false,
}: {
	row: BarRow;
	rule: RuleSuggestion | null;
	search: Partial<ScopeSearch>;
	/** Text alone, for an action under a sentence and not in a row of a table. */
	isPlain?: boolean;
}) {
	const currency = useCurrency();
	if (!isFinding(row)) return null;
	if (!rule)
		return (
			<AddToReviewButton
				isQuiet
				className={isPlain ? PLAIN_ACTION_CLASS : undefined}
				text={(formatMoney) => findingText(row, currency, formatMoney)}
				search={search}
			/>
		);
	return (
		<Button
			asChild
			variant="ghost"
			size="sm"
			className={isPlain ? PLAIN_ACTION_CLASS : ROW_ACTION_CLASS}
		>
			<Link
				to="/settings/rules"
				search={rule}
				aria-label={`Make it a rule: ${row.name}`}
			>
				Make it a rule
			</Link>
		</Button>
	);
}
