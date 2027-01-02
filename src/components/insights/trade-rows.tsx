import { Link } from "@tanstack/react-router";
import { useCurrency } from "@/hooks/use-currency";
import { useClockOf } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { useScopeSearch } from "@/hooks/use-scope-search";
import { useTradeAccount } from "@/hooks/use-trade-account";
import { scaleOf } from "@/lib/bar-scale";
import type { ListedTrade } from "@/lib/insight-groups";
import { averageRText, dayText } from "@/lib/insight-text";
import type { JournalSearch } from "@/lib/journal-search";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { TRADE_SIDE_LABEL, TradeStatus } from "@/lib/trade";
import { traderNote } from "@/lib/trade-note";
import { cn } from "@/lib/utils";
import { ResultBar } from "./result-bar";

/** A short list of trades. A row opens the trade, inside the list of `search`. */
export function TradeRows({
	label,
	trades,
	search,
	withNotes = false,
	withBars = false,
}: {
	label: string;
	trades: ListedTrade[];
	search: Partial<JournalSearch>;
	withNotes?: boolean;
	/** Draws the R of each trade from one zero line. */
	withBars?: boolean;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const clockOf = useClockOf();
	const accountOf = useTradeAccount();
	const scope = useScopeSearch();
	const scale = scaleOf(trades.map(({ r }) => r ?? 0));
	const hasBars = withBars && trades.some(({ r }) => r !== null);
	return (
		<ul aria-label={label}>
			{trades.map((trade) => (
				<li key={trade.id}>
					<Link
						to="/trades/$tradeId"
						params={{ tradeId: String(trade.id) }}
						search={{ ...scope, status: TradeStatus.Closed, ...search }}
						className="flex min-h-[35px] flex-wrap items-center gap-x-3 rounded-md py-1.5 text-sm hover:bg-hover focus-visible:-outline-offset-2 pointer-coarse:min-h-11"
					>
						<span className="min-w-20 shrink-0 text-faint">
							{dayText(trade.closedAt, clockOf(trade))}
						</span>
						<span className="shrink-0">
							{trade.symbol}{" "}
							<span className="text-muted-foreground">
								{TRADE_SIDE_LABEL[trade.side]}
							</span>
						</span>
						{accountOf && (
							<span className="max-w-44 min-w-0 truncate text-xs text-muted-foreground max-md:order-last max-md:max-w-none max-md:basis-full">
								{accountOf(trade)}
							</span>
						)}
						{withNotes && traderNote(trade.notes) && (
							<span className="min-w-0 flex-1 truncate text-pen max-md:order-last max-md:basis-full">
								{traderNote(trade.notes)}
							</span>
						)}
						<span className="ml-auto flex shrink-0 items-center gap-3">
							{hasBars && (
								<span className="w-32 max-md:hidden lg:w-44">
									<ResultBar value={trade.r ?? 0} scale={scale} />
								</span>
							)}
							{(hasBars || trade.r !== null) && (
								<span
									className={cn(
										"text-right text-muted-foreground max-md:hidden",
										hasBars && "min-w-14",
									)}
								>
									{trade.r !== null && averageRText(trade.r)}
								</span>
							)}
							<span
								className={cn(
									"min-w-20 text-right",
									METRIC_TONE_CLASS[toneOf(trade.netPnl)],
								)}
							>
								{formatMoney(trade.netPnl, currency, { signed: true })}
							</span>
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}
