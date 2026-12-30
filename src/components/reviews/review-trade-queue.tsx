import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { useReviewQueue } from "@/hooks/use-review-queue";
import { nextDayKey } from "@/lib/date";
import { toNumber } from "@/lib/journal-format";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { REVIEW_QUEUE_PAGE_SIZE } from "@/lib/review";
import { reviewRowLabel } from "@/lib/review-period";
import { TRADE_SIDE_LABEL } from "@/lib/trade";
import { accountClock, type DayClock, tradingDay } from "@/lib/trading-day";
import type { getReviewQueue } from "@/server/reviewQueueActions";
import { useReviewPreferences } from "./review-preferences";
import { QueueRowsSkeleton } from "./reviews-skeleton";

type QueuedTrade = Awaited<ReturnType<typeof getReviewQueue>>["trades"][number];

function QueueRow({
	trade,
	clock,
	today,
}: {
	trade: QueuedTrade;
	clock: DayClock;
	today: string;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const day = tradingDay(trade.realizedAt, clock);
	const result = toNumber(trade.netPnl);
	return (
		<li>
			<Link
				className="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent focus-visible:bg-accent"
				to="/trades/$tradeId"
				params={{ tradeId: String(trade.id) }}
			>
				<span className="min-w-0">
					<span className="flex items-center gap-2">
						<span className="truncate font-medium">{trade.symbol}</span>
						{trade.reviewedAt && (
							<Badge variant="warning">Changed after your review</Badge>
						)}
					</span>
					<span className="block text-muted-foreground">
						{TRADE_SIDE_LABEL[trade.side]},{" "}
						{reviewRowLabel(
							{ start: day, endExclusive: nextDayKey(day) },
							today,
						)}
					</span>
				</span>
				<span className="flex shrink-0 items-center gap-1">
					{result !== null && (
						<span className={METRIC_TONE_CLASS[toneOf(result)]}>
							{formatMoney(result, currency, { signed: true })}
						</span>
					)}
					<ChevronRight aria-hidden className="size-4 text-faint" />
				</span>
			</Link>
		</li>
	);
}

/** The trades that wait for a review, the oldest first. */
export function ReviewTradeQueue() {
	const preferences = useReviewPreferences();
	const openTradesId = useId();
	const [openTrades, setOpenTrades] = useState(false);
	const [page, setPage] = useState(1);
	const query = useReviewQueue(openTrades, page);
	const clock = accountClock({
		timezone: preferences.data?.timezone ?? "UTC",
		dayEndsAt: preferences.data?.dayEndsAt,
	});
	const today = tradingDay(new Date(), clock);
	const total = query.data?.total;
	return (
		<section className="space-y-3" aria-label="Trades to review">
			<div className="flex items-center gap-2 text-sm text-muted-foreground">
				<Checkbox
					id={openTradesId}
					checked={openTrades}
					onCheckedChange={(checked) => {
						setOpenTrades(checked === true);
						setPage(1);
					}}
				/>
				<label htmlFor={openTradesId}>Include open and pending trades</label>
			</div>
			{query.isPending && <QueueRowsSkeleton />}
			{query.isError && (
				<div role="alert" className="flex items-center gap-3 text-sm">
					<p>Queue could not be loaded.</p>
					<Button variant="outline" size="sm" onClick={() => query.refetch()}>
						Retry
					</Button>
				</div>
			)}
			{total === 0 && (
				<p className="text-sm text-muted-foreground">
					Nothing to review. Every trade in this view is reviewed.
				</p>
			)}
			{query.data && total !== undefined && total > 0 && (
				<>
					<ul className="divide-y divide-border">
						{query.data.trades.map((trade) => (
							<QueueRow
								key={trade.id}
								trade={trade}
								clock={clock}
								today={today}
							/>
						))}
					</ul>
					{total > REVIEW_QUEUE_PAGE_SIZE && (
						<div className="flex items-center justify-end gap-2">
							<span className="mr-2 text-xs text-muted-foreground">
								Page {page} of {Math.ceil(total / REVIEW_QUEUE_PAGE_SIZE)}
							</span>
							<Button
								variant="outline"
								size="sm"
								disabled={page === 1}
								onClick={() => setPage(page - 1)}
							>
								Previous
							</Button>
							<Button
								variant="outline"
								size="sm"
								disabled={page * REVIEW_QUEUE_PAGE_SIZE >= total}
								onClick={() => setPage(page + 1)}
							>
								Next
							</Button>
						</div>
					)}
				</>
			)}
		</section>
	);
}
