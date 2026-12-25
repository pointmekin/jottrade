import { useNavigate, useSearch } from "@tanstack/react-router";
import { EmptyField } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { useDayClock } from "@/hooks/use-day-clock";
import { isTradeAttributeFiltered } from "@/lib/analysis-scope";
import {
	CLEARED_TRADE_FILTERS,
	toPeriodSearch,
	toTradeQuery,
} from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";

/** The state of a page whose period and filters hold no closed trade, with the way out. */
export function NoClosedTrades() {
	const search = useSearch({ from: "/_authenticated/insights" });
	const navigate = useNavigate();
	const isFiltered = isTradeAttributeFiltered({
		...toTradeQuery(search, { from: null, to: null }, useDayClock()),
		portfolioId: 1,
	});
	const isAllTime = search.period === PeriodPreset.All;
	const show = (next: Partial<typeof search>) =>
		navigate({ to: ".", search: (prev) => ({ ...prev, ...next }) });
	return (
		<EmptyField className="min-h-0 border-0 py-12">
			<p className="font-medium">
				{isFiltered
					? "No closed trades match these filters"
					: "No closed trades in these days"}
			</p>
			<p className="mt-1 max-w-sm text-sm text-muted-foreground">
				Insights counts a trade when it closes.
			</p>
			<div className="mt-4 flex flex-wrap justify-center gap-2">
				{isFiltered && (
					<Button
						variant="outline"
						size="sm"
						onClick={() =>
							show({ ...CLEARED_TRADE_FILTERS, savedView: undefined })
						}
					>
						Clear filters
					</Button>
				)}
				{!isAllTime && (
					<Button
						variant="outline"
						size="sm"
						onClick={() => show(toPeriodSearch({ preset: PeriodPreset.All }))}
					>
						Show all time
					</Button>
				)}
			</div>
		</EmptyField>
	);
}
