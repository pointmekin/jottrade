import { Link } from "@tanstack/react-router";
import { AddToReviewButton } from "@/components/dashboard/add-to-review-button";
import type { BarRow } from "@/components/insights/bar-table";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import { formatMoney } from "@/lib/currency";
import { isFinding } from "@/lib/habits";
import { averageRText, ROW_ACTION_CLASS } from "@/lib/insight-text";
import type { ScopeSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";
import type { RuleSuggestion } from "@/lib/rule-suggestion";

function findingText(row: BarRow, currency: string) {
	const average =
		typeof row.avgR === "number" ? `, average ${averageRText(row.avgR)}` : "";
	return `${row.name}: ${plural(row.count, "trade")}${average}, result ${formatMoney(row.totalPnl, currency, { signed: true })}.`;
}

/** What to do about a costly habit: a rule when one can check it, else a line in the next review. */
export function HabitAction({
	row,
	rule,
	search,
}: {
	row: BarRow;
	rule: RuleSuggestion | null;
	search: Partial<ScopeSearch>;
}) {
	const currency = useCurrency();
	if (!isFinding(row)) return null;
	if (!rule)
		return (
			<AddToReviewButton
				isQuiet
				text={findingText(row, currency)}
				search={search}
			/>
		);
	return (
		<Button asChild variant="ghost" size="sm" className={ROW_ACTION_CLASS}>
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
