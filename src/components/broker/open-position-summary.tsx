import { SyncNow } from "@/components/broker/sync-now";
import { MetricLabel } from "@/components/metric-label";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useOpenPosition } from "@/hooks/use-broker";
import { useCurrency } from "@/hooks/use-currency";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { useNow } from "@/hooks/use-now";
import { Broker } from "@/lib/broker";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { formatEntryDate } from "@/lib/journal-format";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { describePriceAge } from "@/lib/open-position";
import { describeGap } from "@/lib/price-gap-text";
import { cn } from "@/lib/utils";

function PriceLine({
	portfolioId,
	price,
	readAt,
	symbol,
}: {
	portfolioId: number;
	price: string;
	readAt: string;
	symbol: string;
}) {
	const { timeZone } = useDayClock(portfolioId);
	const age = describePriceAge(readAt, useNow());
	return (
		<span className="tabular-nums">
			Price {formatInstrumentPrice(price, symbol)}
			{` at ${formatEntryDate(readAt, timeZone)}`}
			{age && ` (${age})`}
		</span>
	);
}

/** What an open trade was worth at the last sync, or why that is not known. */
export function OpenPositionSummary({
	trade,
}: {
	trade: { id: number; portfolioId: number; symbol: string };
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const { data, isPending, isError, refetch } = useOpenPosition(
		trade.portfolioId,
		trade.id,
	);
	if (isPending) return <Skeleton className="h-12 w-64" />;
	if (isError)
		return (
			<p className="text-sm text-muted-foreground">
				The current price could not be loaded.{" "}
				<Button
					variant="link"
					size="sm"
					className="h-auto px-0"
					onClick={() => refetch()}
				>
					Try again
				</Button>
			</p>
		);
	if (!data) return null;
	const result =
		data.floatingResult === null ? null : Number(data.floatingResult);
	const gap = describeGap(data, trade.symbol, currency);
	return (
		<section aria-label="Open position">
			{result === null ? (
				<p className="text-3xl font-medium tracking-[-0.02em]">Open</p>
			) : (
				<>
					<MetricLabel label="Floating result">
						<p>
							What the position gains or loses at this price. Fees, funding and
							swap are not in it. It counts in net P&L, win rate, reviews and
							exports only after the trade closes.
						</p>
					</MetricLabel>
					<p
						className={cn(
							"mt-2 text-3xl font-medium tracking-[-0.02em]",
							METRIC_TONE_CLASS[toneOf(result)],
						)}
					>
						{formatMoney(result, currency, { signed: true })}
					</p>
				</>
			)}
			<div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
				{data.price !== null && data.readAt !== null && (
					<PriceLine
						portfolioId={trade.portfolioId}
						price={data.price}
						readAt={data.readAt}
						symbol={trade.symbol}
					/>
				)}
				{gap && <span>{gap}</span>}
				{data.connectionId !== null && (
					<SyncNow connectionId={data.connectionId} />
				)}
			</div>
			{result !== null && data.broker === Broker.Exness && (
				<p className="mt-1 max-w-prose text-sm text-muted-foreground">
					JotTrade calculates this result from the last one-minute price, so it
					can differ from the Exness app. Swap and commission are not in it.
				</p>
			)}
		</section>
	);
}
