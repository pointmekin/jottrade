import { useEffect, useState } from "react";
import { MetricLabel } from "@/components/metric-label";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useOpenPosition, useSyncBroker } from "@/hooks/use-broker";
import { useCurrency } from "@/hooks/use-currency";
import { BROKER_INFO } from "@/lib/broker";
import { formatMoney } from "@/lib/currency";
import { formatInstrumentPrice } from "@/lib/instrument-price";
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
	{ gap, broker, price }: OpenPositionPrice,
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
		case PriceGap.Unsupported:
			return `${name} does not share the price of an open position.`;
		case PriceGap.OtherCurrency:
			return `The result is not in ${currency}, the currency of this account.`;
		case PriceGap.NotRead:
			return "The last sync has no price for this trade.";
		case PriceGap.NotReturned:
			return price
				? `${name} did not return the result at the last sync.`
				: `${name} did not return a price at the last sync.`;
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
			{age && `, ${age}`}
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
	if (isPending) return <Skeleton className="mb-6 h-5 w-64" />;
	if (isError)
		return (
			<p className="mb-6 text-sm text-muted-foreground">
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
	const gap = describeGap(data, currency);
	return (
		<section className="mb-6" aria-label="Open position">
			{result !== null && (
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
				{data.connectionId !== null && data.gap !== PriceGap.Unsupported && (
					<SyncNow connectionId={data.connectionId} />
				)}
			</div>
		</section>
	);
}
