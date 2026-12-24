import { Link } from "@tanstack/react-router";
import { TagList } from "@/components/tags/tag-chip";
import { Badge } from "@/components/ui/badge";
import type { AccountEntryRecord } from "@/lib/account-entry";
import { formatEntryDate, toNumber } from "@/lib/journal-format";
import { UNAVAILABLE } from "@/lib/metric";
import type { Trade } from "@/lib/trade";
import { toTradeListSearch } from "@/lib/trade-list";
import {
	AdjustmentPill,
	Money,
	Price,
	SidePill,
	TradeStatusText,
} from "./journal-cells";

function PriceField({
	label,
	value,
	symbol,
}: {
	label: string;
	value: string | null;
	symbol: string;
}) {
	return (
		<div>
			<p className="text-xs text-muted-foreground">{label}</p>
			<p className="min-w-0 text-xs text-foreground">
				<Price value={value} symbol={symbol} />
			</p>
		</div>
	);
}

export function TradeCard({
	trade,
	currency,
}: {
	trade: Trade;
	currency: string;
}) {
	const returnPercent = toNumber(trade.returnPercent);
	const entryDate = formatEntryDate(trade.entryDate);

	return (
		<Link
			to="/trades/$tradeId"
			params={{ tradeId: String(trade.id) }}
			search={toTradeListSearch}
			className="rounded-lg border bg-card block min-h-11 p-3 transition-colors hover:bg-hover focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-2"
			aria-label={`Review ${trade.symbol} ${trade.side} trade from ${entryDate}`}
		>
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<span className="font-medium text-foreground">{trade.symbol}</span>
						<SidePill side={trade.side} />
						<Badge variant="secondary">
							<TradeStatusText trade={trade} />
						</Badge>
					</div>
					<p className="mt-1 text-xs text-muted-foreground">{entryDate}</p>
					{Boolean(trade.tags?.length) && (
						<div className="mt-1.5">
							<TagList tags={trade.tags} />
						</div>
					)}
				</div>
				<div className="shrink-0 text-right">
					<p className="text-sm">
						<Money
							value={toNumber(trade.netPnl)}
							currency={currency}
							signed
							isResult
						/>
					</p>
					<p className="text-xs text-muted-foreground">{"net P&L"}</p>
				</div>
			</div>
			<div className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-2.5">
				<PriceField
					label="Entry"
					value={trade.entryPrice}
					symbol={trade.symbol}
				/>
				<PriceField
					label="Exit"
					value={trade.exitPrice}
					symbol={trade.symbol}
				/>
				<div>
					<p className="text-xs text-muted-foreground">Qty</p>
					<p className="min-w-0 text-xs text-foreground">
						{trade.quantity || UNAVAILABLE}
					</p>
				</div>
			</div>
			{returnPercent !== null && (
				<p className="mt-2 text-right text-xs text-muted-foreground">
					{`${returnPercent >= 0 ? "+" : ""}${returnPercent.toFixed(2)}% price return`}
				</p>
			)}
		</Link>
	);
}

export function AdjustmentCard({
	adjustment,
	currency,
}: {
	adjustment: AccountEntryRecord;
	currency: string;
}) {
	return (
		<div className="rounded-lg border block min-h-11 bg-hover p-3">
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<span className="font-medium text-foreground">
							Account adjustment
						</span>
						<AdjustmentPill />
					</div>
					<p className="mt-1 text-xs text-muted-foreground">
						{formatEntryDate(adjustment.occurredAt)}
					</p>
				</div>
				<div className="shrink-0 text-right">
					<p className="text-sm">
						<Money value={adjustment.amount} currency={currency} signed />
					</p>
					<p className="text-xs text-muted-foreground">balance change</p>
				</div>
			</div>
			{adjustment.note && (
				<p className="mt-3 truncate border-t border-border pt-2.5 text-xs text-muted-foreground">
					{adjustment.note}
				</p>
			)}
		</div>
	);
}
