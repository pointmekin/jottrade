import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { useCurrency } from "@/hooks/use-currency";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { useWasSeen } from "@/hooks/use-was-seen";
import { SymbolMatch } from "@/lib/analysis-scope";
import { formatEntryDate, toNumber } from "@/lib/journal-format";
import { CLEARED_TRADE_FILTERS, JournalView } from "@/lib/journal-search";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { PeriodPreset } from "@/lib/period";
import { QueryKey } from "@/lib/query-keys";
import { plural } from "@/lib/risk-rule-format";
import { TRADE_SIDE_LABEL, type Trade, TradeStatus } from "@/lib/trade";
import type { TradeListSearch } from "@/lib/trade-list";
import { TradeOutcome } from "@/lib/trade-outcome";
import { calculateRealizedR } from "@/lib/trade-risk";
import { rText } from "@/lib/trade-story";
import { cn } from "@/lib/utils";
import { getTrades } from "@/server/getTrades";

const SHOWN = 5;
const FEW = 20;

/** Closed trades in the same symbol and direction, from the whole history of the account. */
export function SimilarTrades({
	trade,
}: {
	trade: Trade & { portfolioId: number };
}) {
	const currency = useCurrency();
	const { setActiveAccount } = useAccounts();
	const { portfolioId, symbol, side } = trade;
	const filter = {
		symbol,
		symbolMatch: SymbolMatch.Exact,
		side,
		status: TradeStatus.Closed,
	};
	const ref = useRef<HTMLDivElement>(null);
	const isSeen = useWasSeen(ref);
	const query = useQuery({
		queryKey: [QueryKey.SimilarTrades, portfolioId, symbol, side],
		queryFn: () => getTrades({ data: { ...filter, portfolioId } }),
		enabled: isSeen,
	});
	const name = `${symbol} ${TRADE_SIDE_LABEL[side].toLowerCase()}`;
	const others = (query.data?.trades ?? []).filter(
		(item) => item.id !== trade.id,
	);
	const total =
		(query.data?.total ?? 0) - (trade.status === TradeStatus.Closed ? 1 : 0);
	// The Trades page keeps each scope param that a link leaves out, so this link clears them.
	const listSearch = {
		...CLEARED_TRADE_FILTERS,
		...filter,
		savedView: undefined,
		dateFrom: undefined,
		dateTo: undefined,
		period: PeriodPreset.All,
		view: JournalView.Trades,
	};
	const shown = others.slice(0, SHOWN);
	const won = shown.filter((item) => item.outcome === TradeOutcome.Win).length;
	const lead =
		total > shown.length ? `the last ${shown.length}` : String(shown.length);
	const summary = `${plural(total, "other closed trade")}, ${name}. ${won} of ${lead} won.`;
	const results = shown.map((item) => Math.abs(toNumber(item.netPnl) ?? 0));
	return (
		<div ref={ref}>
			<Panel
				title="Similar trades"
				description={
					others.length > 0 &&
					`${summary}${total < FEW ? " Few trades, so do not read a pattern into them." : ""}`
				}
				actions={
					others.length > 0 && (
						<Button asChild variant="outline">
							<Link
								to="/trades"
								search={listSearch}
								// The trades of this account, also when the page came from "All accounts".
								onClick={() => setActiveAccount(portfolioId)}
							>
								See them in Trades
							</Link>
						</Button>
					)
				}
			>
				{query.isPending && <Skeleton className="h-24 w-full" />}
				{query.isError && (
					<p role="alert" className="text-sm">
						The similar trades did not load.{" "}
						<Button variant="outline" size="sm" onClick={() => query.refetch()}>
							Try again
						</Button>
					</p>
				)}
				{query.data && others.length === 0 && (
					<p className="text-sm text-muted-foreground">
						{`No other closed ${name} in this account.`}
					</p>
				)}
				{others.length > 0 && (
					<ul>
						{shown.map((item) => (
							<SimilarRow
								key={item.id}
								trade={item}
								currency={currency}
								largest={Math.max(...results)}
								search={listSearch}
							/>
						))}
					</ul>
				)}
			</Panel>
		</div>
	);
}

/** The result as a bar from the middle: a loss to the left, a win to the right. */
function ResultBar({ result, largest }: { result: number; largest: number }) {
	const width = largest > 0 ? (Math.abs(result) / largest) * 50 : 0;
	return (
		<span aria-hidden="true" className="relative h-4 max-sm:hidden">
			<span className="absolute inset-y-0 left-1/2 border-l border-edge" />
			<span
				className={cn(
					"absolute inset-y-0.5 rounded-xs",
					result < 0 ? "right-1/2 bg-destructive" : "left-1/2 bg-success",
				)}
				style={{ width: `${width}%` }}
			/>
		</span>
	);
}

function SimilarRow({
	trade,
	currency,
	largest,
	search,
}: {
	trade: Trade;
	currency: string;
	/** The largest result in the list, which has the longest bar. */
	largest: number;
	search: TradeListSearch;
}) {
	const { formatMoney } = useMoney();
	const { timeZone } = useDayClock();
	const result = toNumber(trade.netPnl);
	const realizedR = calculateRealizedR(trade, currency);
	return (
		<li>
			<Link
				to="/trades/$tradeId"
				params={{ tradeId: String(trade.id) }}
				search={search}
				className="-mx-2 grid min-h-[35px] grid-cols-[1fr_auto_6rem] sm:grid-cols-[7rem_minmax(0,1fr)_3.5rem_6rem] items-center gap-3 rounded-md px-2 hover:bg-hover pointer-coarse:min-h-10"
			>
				<span className="text-muted-foreground">
					{formatEntryDate(trade.entryDate, timeZone)}
				</span>
				<ResultBar result={result ?? 0} largest={largest} />
				<span className="text-right text-muted-foreground">
					{realizedR === null ? "" : rText(realizedR)}
				</span>
				<span className={cn("text-right", METRIC_TONE_CLASS[toneOf(result)])}>
					{result === null
						? "No result"
						: formatMoney(result, currency, { signed: true })}
				</span>
			</Link>
		</li>
	);
}
