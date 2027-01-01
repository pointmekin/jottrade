import { useSearch } from "@tanstack/react-router";
import { RiskMetrics } from "@/components/dashboard/RiskMetrics";
import { BarTable } from "@/components/insights/bar-table";
import { FigureOverTime } from "@/components/insights/figure-over-time";
import { InsightQuery } from "@/components/insights/insight-query";
import { InsightSection } from "@/components/insights/insight-section";
import { MonthReturns } from "@/components/insights/month-returns";
import { TradeRows } from "@/components/insights/trade-rows";
import {
	BreakevenNote,
	WinRateCard,
} from "@/components/insights/win-rate-card";
import { MetricCard } from "@/components/metric-card";
import { useAccounts } from "@/hooks/use-accounts";
import { useCurrency } from "@/hooks/use-currency";
import { useDashboardAnalytics } from "@/hooks/use-dashboard-analytics";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import type { TradeStats } from "@/lib/analytics";
import type { ListedTrade } from "@/lib/insight-groups";
import { recordText } from "@/lib/insight-text";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { UNAVAILABLE } from "@/lib/metric";
import { plural } from "@/lib/risk-rule-format";
import { withoutExitText } from "@/lib/risk-text";
import { SortDirection, TradeSortField } from "@/lib/trade-sort";
import { heldText } from "@/lib/trade-story";
import { screenClock } from "@/lib/trading-day";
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
	const { formatMoney } = useMoney();
	const withoutExit = withoutExitText(
		held.winners.withoutExit + held.losers.withoutExit,
	);
	const { winRate, winningTrades, losingTrades, breakevenTrades } = stats;
	return (
		<div className="metric-row grid-cols-2 md:grid-cols-4">
			<MetricCard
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
			<WinRateCard
				winRate={winRate}
				neededWinRate={stats.neededWinRate}
				decidedTrades={winningTrades + losingTrades}
				sub={recordText(winningTrades, losingTrades, breakevenTrades)}
				definition={`Wins over wins plus losses, without breakeven trades. The profit factor is ${stats.profitFactor?.toFixed(2) ?? "not known"}: gross profit over gross loss.`}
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
	const { timeZone } = useDayClock();
	const { group } = useAccounts();
	const zones = new Set(
		group?.accounts.map((account) => screenClock(account).timeZone),
	);
	return (
		<>
			{data.months.length > 0 && (
				<MonthReturns
					months={data.months}
					hasAdjustments={data.hasAdjustments}
				/>
			)}
			<FigureOverTime overTime={data.overTime} />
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
			<InsightSection
				title="By entry hour"
				detail={
					zones.size > 1
						? "Clock hours in the time zone of each account"
						: `Clock hours in ${timeZone}`
				}
			>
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
