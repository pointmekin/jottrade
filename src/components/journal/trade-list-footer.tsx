import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMoney } from "@/hooks/use-money";
import type { TradeListData } from "@/hooks/use-trade-list";
import { plural } from "@/lib/risk-rule-format";

type PagesProps = Pick<TradeListData, "total" | "page" | "pageSize"> & {
	/** The page of the address. It is not `page` while its rows load. */
	askedPage: number;
	onPageChange: (page: number) => void;
	/** The pointer or the focus is on the button of this page. */
	onPageIntent: (page: number) => void;
};

export function ListPages({
	total,
	page,
	pageSize,
	askedPage,
	onPageChange,
	onPageIntent,
}: PagesProps) {
	const lastPage = Math.ceil(total / pageSize);
	if (lastPage <= 1) return null;
	return (
		<nav aria-label="Pages" className="flex items-center gap-1">
			<Button
				variant="ghost"
				size="icon"
				aria-label="Previous page"
				disabled={askedPage <= 1}
				onClick={() => onPageChange(askedPage - 1)}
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
				disabled={askedPage >= lastPage}
				onPointerEnter={() => onPageIntent(askedPage + 1)}
				onFocus={() => onPageIntent(askedPage + 1)}
				onClick={() => onPageChange(askedPage + 1)}
			>
				<ChevronRight strokeWidth={1.5} />
			</Button>
		</nav>
	);
}

/** The totals of the whole list, and its pages. */
export function TradeListFooter({
	summary,
	currency,
	pages,
}: {
	summary: TradeListData["closedSummary"];
	currency: string;
	pages: PagesProps;
}) {
	const { formatMoney } = useMoney();
	return (
		<div className="flex min-h-12 flex-wrap items-center gap-x-4 text-sm">
			<p className="text-muted-foreground">
				{plural(pages.total, "trade")}, {summary.count} closed
			</p>
			<ListPages {...pages} />
			<p className="ml-auto font-medium tabular-nums">
				<span className="sr-only">Result of the closed trades: </span>
				{formatMoney(summary.netPnl, currency, { signed: true })}
			</p>
		</div>
	);
}
