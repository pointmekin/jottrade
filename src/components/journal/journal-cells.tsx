import { SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/currency";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { METRIC_TONE_CLASS, toneOf, UNAVAILABLE } from "@/lib/metric";
import { partlyClosedLabel } from "@/lib/position";
import type { Trade, TradeSide } from "@/lib/trade";
import { cn } from "@/lib/utils";

export function Dash() {
	return <span className="text-muted-foreground">{UNAVAILABLE}</span>;
}

export function SidePill({ side }: { side: TradeSide }) {
	return <Badge variant="secondary">{side}</Badge>;
}

export function TradeStatusText({
	trade,
}: {
	trade: Pick<Trade, "status" | "quantity" | "closedQuantity">;
}) {
	return <>{partlyClosedLabel(trade) ?? trade.status ?? UNAVAILABLE}</>;
}

export function AdjustmentPill() {
	return (
		<Badge variant="secondary">
			<SlidersHorizontal className="size-3" />
			Adjustment
		</Badge>
	);
}

export function Money({
	value,
	currency,
	signed,
	isResult,
}: {
	value: number | null;
	currency: string;
	signed?: boolean;
	/** The result of a trade. Only a result is green or red. */
	isResult?: boolean;
}) {
	if (value === null) return <Dash />;
	return (
		<span className={cn(isResult && METRIC_TONE_CLASS[toneOf(value)])}>
			{formatMoney(value, currency, { signed })}
		</span>
	);
}

export function Price({
	value,
	symbol,
}: {
	value: string | null;
	symbol: string;
}) {
	return (
		<span className="break-all">{formatInstrumentPrice(value, symbol)}</span>
	);
}
