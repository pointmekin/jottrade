import { useSearch } from "@tanstack/react-router";
import { RiskMetrics } from "@/components/dashboard/RiskMetrics";
import { BarTable } from "@/components/insights/bar-table";
import { InsightQuery } from "@/components/insights/insight-query";
import { InsightSection } from "@/components/insights/insight-section";
import { TradeRows } from "@/components/insights/trade-rows";
import { MetricCard } from "@/components/metric-card";
import { useCurrency } from "@/hooks/use-currency";
import { useDashboardAnalytics } from "@/hooks/use-dashboard-analytics";
import type { TradeStats } from "@/lib/analytics";
import { formatMoney } from "@/lib/currency";
import type { ListedTrade } from "@/lib/insight-groups";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { MetricVariant, UNAVAILABLE } from "@/lib/metric";
import { plural } from "@/lib/risk-rule-format";
import { SortDirection, TradeSortField } from "@/lib/trade-sort";
import { heldText } from "@/lib/trade-story";
import type { PerformanceInsights } from "@/server/getInsights";

const HOUR_MS = 3_600_000;

const hoursText = (hours: number | null) =>
	(hours !== null && heldText(new Date(0), new Date(hours * HOUR_MS))) ||
	UNAVAILABLE;

function ResultFigures({
	stats,
	insights: { streaks, held },
}: {
	stats: TradeStats;
	insights: PerformanceInsights;
}) {
	const currency = useCurrency();
	const { winRate, winningTrades, losingTrades, breakevenTrades } = stats;
	return (
		<div className="metric-row grid-cols-2 md:grid-cols-4">
			<MetricCard
				variant={MetricVariant.Cell}
				label="Net P&L"
				value={formatMoney(stats.totalPnL, currency, { signed: true })}
				sub={`Across ${plural(stats.totalTrades, "trade")}`}
				definition={
					<p>
						{
							"Net P&L of trades closed in the period, plus broker adjustments such as swaps and dividends."
						}
					</p>
				}
			/>
			<MetricCard
				variant={MetricVariant.Cell}
				label="Win rate"
				value={winRate === null ? UNAVAILABLE : `${winRate.toFixed(1)}%`}
				sub={`${winningTrades}W / ${losingTrades}L / ${breakevenTrades} scratch · PF ${stats.profitFactor?.toFixed(2) ?? UNAVAILABLE}`}
				definition={
					<p>
						Wins over wins plus losses, without breakeven (scratch) trades. PF
						is profit factor: gross profit over gross loss.
					</p>
				}
			/>
			<MetricCard
				variant={MetricVariant.Cell}
				label="Longest streaks"
				value={`${streaks.wins}W / ${streaks.losses}L`}
				sub="In a row, by close"
				definition={
					<p>
						The most winning and the most losing trades in a row. A breakeven
						trade ends a streak.
					</p>
				}
			/>
			<MetricCard
				variant={MetricVariant.Cell}
				label="Time held"
				value={hoursText(held.winners)}
				sub={`Winners. Losers ${hoursText(held.losers)}`}
				definition={<p>Mean time from entry to exit.</p>}
			/>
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

export function PerformanceMore({ data }: { data: PerformanceInsights }) {
	const search = useSearch({ from: "/_authenticated/insights" });
	const { summary, advanced } = useDashboardAnalytics(search);
	return (
		<>
			<InsightSection title="Risk and result">
				<div className="space-y-5">
					<InsightQuery query={summary} name="result figures">
						{({ stats }) => <ResultFigures stats={stats} insights={data} />}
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
			<div className="grid gap-x-14 gap-y-8 lg:grid-cols-2">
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
			<InsightSection title="By entry hour" detail="In your timezone">
				<BarTable
					label="Result by entry hour"
					groupHead="Entry hour"
					rows={data.byEntryHour}
					searchOf={(key) => drillDownSearch(ChartGroup.EntryHour, key)}
				/>
			</InsightSection>
		</>
	);
}
