import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import type { HomeSummary } from "@/hooks/use-home";
import { plural } from "@/lib/risk-rule-format";

/** With a filter on, says which numbers are about the filtered trades and which about the whole account. */
export function ScopeNotice({
	summary,
	isAllTime,
	onClear,
}: {
	summary: HomeSummary;
	isAllTime: boolean;
	onClear: () => void;
}) {
	const { group } = useAccounts();
	const { scope, stats } = summary;
	const { isFiltered, excludedAdjustments } = scope;
	if (stats.totalTrades === 0 && isAllTime && !isFiltered)
		return (
			<div className="mb-6 text-sm">
				<h2 className="text-base font-medium">No closed trades yet</h2>
				<p className="mt-1 text-muted-foreground">
					Your result shows here after you close a trade.
				</p>
			</div>
		);
	if (stats.totalTrades === 0)
		return (
			<div className="mb-6 text-sm">
				<h2 className="text-base font-medium">
					{isFiltered
						? "No closed trades match these filters"
						: "No closed trades in this period"}
				</h2>
				<p className="mt-1 text-muted-foreground">
					{isFiltered
						? "Clear the filters to see your trades of all time."
						: "Choose more days to see older trades."}
				</p>
				<Button variant="outline" className="mt-3" onClick={onClear}>
					{isFiltered ? "Clear filters" : "Show all time"}
				</Button>
			</div>
		);
	if (!isFiltered) return null;
	return (
		<p className="mb-4 max-w-prose text-sm text-muted-foreground">
			Filtered: Result, the numbers under it, Worth a look and Latest trades.
			Today, Open and Balance are{" "}
			{group ? "all counted accounts" : "the whole account"}.
			{excludedAdjustments > 0 &&
				` Result leaves out ${plural(excludedAdjustments, "account adjustment")}.`}
		</p>
	);
}
