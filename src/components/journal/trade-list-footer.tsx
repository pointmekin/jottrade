import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TradeListData } from "@/hooks/use-trade-list";
import { formatMoney } from "@/lib/currency";
import { plural } from "@/lib/risk-rule-format";

export function ListPages({
	total,
	page,
	pageSize,
	onPageChange,
}: Pick<TradeListData, "total" | "page" | "pageSize"> & {
	onPageChange: (page: number) => void;
}) {
	const lastPage = Math.ceil(total / pageSize);
	if (lastPage <= 1) return null;
	return (
		<nav aria-label="Pages" className="flex items-center gap-1">
			<Button
				variant="ghost"
				size="icon"
				aria-label="Previous page"
				disabled={page <= 1}
				onClick={() => onPageChange(page - 1)}
			>
				<ChevronLeft strokeWidth={1.5} />
			</Button>
			<span className="text-muted-foreground">
				Page {page} of {lastPage}
			</span>
			<Button
				variant="ghost"
				size="icon"
				aria-label="Next page"
				disabled={page >= lastPage}
				onClick={() => onPageChange(page + 1)}
			>
				<ChevronRight strokeWidth={1.5} />
			</Button>
		</nav>
	);
}

/** The totals of the whole list, and its pages. */
export function TradeListFooter({
	list: { total, closedSummary, page, pageSize },
	currency,
	onPageChange,
}: {
	list: Pick<TradeListData, "total" | "closedSummary" | "page" | "pageSize">;
	currency: string;
	onPageChange: (page: number) => void;
}) {
	return (
		<div className="flex min-h-12 flex-wrap items-center gap-x-4 text-sm">
			<p className="text-muted-foreground">
				{plural(total, "trade")}, {closedSummary.count} closed
			</p>
			<ListPages {...{ total, page, pageSize, onPageChange }} />
			<p className="ml-auto font-medium tabular-nums">
				<span className="sr-only">Result of the closed trades: </span>
				{formatMoney(closedSummary.netPnl, currency, { signed: true })}
			</p>
		</div>
	);
}
