import { useSearch } from "@tanstack/react-router";
import { RiskMetrics } from "@/components/dashboard/RiskMetrics";
import { InsightQuery } from "@/components/insights/insight-query";
import { InsightSection } from "@/components/insights/insight-section";
import { MonthReturns } from "@/components/insights/month-returns";
import { TradeRows } from "@/components/insights/trade-rows";
import {
	BreakevenNote,
	WinRateCard,
} from "@/components/insights/win-rate-card";
import { MetricCard } from "@/components/metric-card";
import { useCurrency } from "@/hooks/use-currency";
import { useDashboardAnalytics } from "@/hooks/use-dashboard-analytics";
import { useMoney } from "@/hooks/use-money";
import type { TradeStats } from "@/lib/analytics";
import type { ListedTrade } from "@/lib/insight-groups";
import { recordText } from "@/lib/insight-text";
import { METRIC_TONE_CLASS, toneOf, UNAVAILABLE } from "@/lib/metric";
import { plural } from "@/lib/risk-rule-format";
import { withoutExitText } from "@/lib/risk-text";
import { SortDirection, TradeSortField } from "@/lib/trade-sort";
import { heldText } from "@/lib/trade-story";
import type { PerformanceInsights } from "@/server/getInsights";

const HOUR_MS = 3_600_000;

const hoursText = (hours: number | null) =>
	(hours !== null && heldText(new Date(0), new Date(hours * HOUR_MS))) ||
	UNAVAILABLE;

function ResultFigures({
	stats,
	insights: { streaks, held, byStrategy },
}: {
	stats: TradeStats;
	insights: PerformanceInsights;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const withoutExit = withoutExitText(
		held.winners.withoutExit + held.losers.withoutExit,
	);
	const tradesTotal = byStrategy.reduce((sum, row) => sum + row.totalPnl, 0);
	// The top of the page already has the result of the trades alone.
	const hasAdjustedTotal = Math.abs(stats.totalPnL - tradesTotal) >= 0.005;
	const { winRate, winningTrades, losingTrades, breakevenTrades } = stats;
	return (
		<div className="metric-row grid-cols-2 md:grid-cols-4">
			<WinRateCard
				winRate={winRate}
				neededWinRate={stats.neededWinRate}
				wins={winningTrades}
				losses={losingTrades}
				breakeven={breakevenTrades}
				sub={recordText(winningTrades, losingTrades, breakevenTrades)}
				definition="Wins over wins plus losses, without breakeven trades."
			/>
			<MetricCard
				label="Profit factor"
				value={stats.profitFactor?.toFixed(2) ?? UNAVAILABLE}
				sub={
					stats.profitFactor === null
						? "Needs a losing trade"
						: "Money won for each 1.00 lost"
				}
			/>
			<MetricCard
				label="Longest streaks"
				value={plural(streaks.wins, "win")}
				sub={plural(streaks.losses, "loss", "losses")}
				definition={
					<p>
						The most winning and the most losing trades in a row. A breakeven
						trade ends a streak.
					</p>
				}
			/>
			<MetricCard
				label="Time held"
				value={hoursText(held.winners.hours)}
				sub={[`Winners. Losers ${hoursText(held.losers.hours)}`, withoutExit]
					.filter(Boolean)
					.join(". ")}
				definition={
					<p>
						Mean time from entry to exit. A trade without an exit time is left
						out.
					</p>
				}
			/>
			{hasAdjustedTotal && (
				<MetricCard
					label="Net P&L"
					value={
						<span className={METRIC_TONE_CLASS[toneOf(stats.totalPnL)]}>
							{formatMoney(stats.totalPnL, currency, { signed: true })}
						</span>
					}
					sub="Trades and broker adjustments"
					definition={
						<p>
							{
								"Net P&L of trades closed in the period, plus broker adjustments such as swaps and dividends."
							}
						</p>
					}
				/>
			)}
		</div>
	);
}

function Extremes({
	title,
	trades,
	dir,
	empty,
}: {
	title: string;
	trades: ListedTrade[];
	dir: SortDirection;
	empty: string;
}) {
	return (
		<InsightSection title={title}>
			{trades.length ? (
				<TradeRows
					label={title}
					trades={trades}
					search={{ sort: TradeSortField.NetPnl, dir }}
				/>
			) : (
				<p className="text-sm text-muted-foreground">{empty}</p>
			)}
		</InsightSection>
	);
}

/** What follows the pictures: each month, the risk, and the best and worst trades. */
export function PerformanceMore({ data }: { data: PerformanceInsights }) {
	const search = useSearch({ from: "/_authenticated/insights" });
	const { summary, advanced } = useDashboardAnalytics(search);
	return (
		<>
			{data.months.length > 0 && (
				<MonthReturns
					months={data.months}
					hasAdjustments={data.hasAdjustments}
				/>
			)}
			<InsightSection title="Risk and result">
				<div className="space-y-5">
					<InsightQuery query={summary} name="result figures">
						{({ stats }) => (
							<div className="space-y-3">
								<ResultFigures stats={stats} insights={data} />
								<BreakevenNote />
							</div>
						)}
					</InsightQuery>
					<InsightQuery query={advanced} name="risk figures">
						{({ riskMetrics }) => (
							<RiskMetrics
								metrics={riskMetrics}
								isAccountWide={summary.data?.scope.isFiltered}
							/>
						)}
					</InsightQuery>
				</div>
			</InsightSection>
			<div className="grid gap-4 lg:grid-cols-2">
				<Extremes
					title="Best trades"
					trades={data.best}
					dir={SortDirection.Desc}
					empty="No winning trade here."
				/>
				<Extremes
					title="Worst trades"
					trades={data.worst}
					dir={SortDirection.Asc}
					empty="No losing trade here."
				/>
			</div>
		</>
	);
}
