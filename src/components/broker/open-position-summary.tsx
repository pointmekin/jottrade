import { useEffect, useState } from "react";
import { MetricLabel } from "@/components/metric-label";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useOpenPosition, useSyncBroker } from "@/hooks/use-broker";
import { useCurrency } from "@/hooks/use-currency";
import { BROKER_INFO, Broker } from "@/lib/broker";
import { formatMoney } from "@/lib/currency";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { formatEntryDate } from "@/lib/journal-format";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import {
	describePriceAge,
	type OpenPositionPrice,
	PriceGap,
} from "@/lib/open-position";
import { cn } from "@/lib/utils";

const AGE_TICK_MS = 15_000;

function useNow() {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), AGE_TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}

function describeGap(
	{ gap, broker }: OpenPositionPrice,
	symbol: string,
	currency: string,
): string | null {
	const name = broker ? BROKER_INFO[broker].name : "The broker";
	switch (gap) {
		case PriceGap.Manual:
			return "You logged this trade by hand, so it has no live price.";
		case PriceGap.FromFile:
			return "This trade came from a file, so it has no live price.";
		case PriceGap.Disconnected:
			return `${name} is not connected to this account, so this trade has no live price.`;
		case PriceGap.OtherQuote:
			return `${symbol} is not quoted in ${currency}, so JotTrade does not calculate a result.`;
		case PriceGap.OtherCurrency:
			return `The result is not in ${currency}, the currency of this account.`;
		case PriceGap.NotRead:
			return "The last sync has no price for this trade.";
		case PriceGap.NotReturned:
			return `The last sync could not get a price from ${name}.`;
		case PriceGap.NoResult:
			return `The last sync could not get the data for a result from ${name}.`;
		default:
			return null;
	}
}

function PriceLine({
	price,
	readAt,
	symbol,
}: {
	price: string;
	readAt: string;
	symbol: string;
}) {
	const age = describePriceAge(readAt, useNow());
	return (
		<span className="tabular-nums">
			Price {formatInstrumentPrice(price, symbol)}
			{` at ${formatEntryDate(readAt)}`}
			{age && ` (${age})`}
		</span>
	);
}

function SyncNow({ connectionId }: { connectionId: number }) {
	const sync = useSyncBroker();
	return (
		<Button
			variant="link"
			size="sm"
			className="h-auto px-0 pointer-coarse:min-h-9 pointer-coarse:px-0"
			disabled={sync.isPending}
			onClick={() => sync.mutate(connectionId)}
		>
			{sync.isPending ? "Syncing…" : "Sync now"}
		</Button>
	);
}

/** What an open trade was worth at the last sync, or why that is not known. */
export function OpenPositionSummary({
	trade,
}: {
	trade: { id: number; portfolioId: number; symbol: string };
}) {
	const currency = useCurrency();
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
