import { createFileRoute } from "@tanstack/react-router";
import { Breakdown } from "@/components/insights/breakdown";
import { FigureOverTime } from "@/components/insights/figure-over-time";
import { InsightQuery } from "@/components/insights/insight-query";
import { MonthReturns } from "@/components/insights/month-returns";
import { NoClosedTrades } from "@/components/insights/no-closed-trades";
import { PerformanceMore } from "@/components/insights/performance-more";
import { SessionHeatmap } from "@/components/insights/session-heatmap";
import { SessionsChanged } from "@/components/insights/sessions-changed";
import { SpreadChart } from "@/components/insights/spread-chart";
import { usePerformanceInsights } from "@/hooks/use-insights";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/insights/performance")({
	head: pageTitle("Performance"),
	component: PerformancePage,
});

function PerformancePage() {
	const query = usePerformanceInsights();
	return (
		<InsightQuery query={query} name="performance">
			{(data) =>
				data.closedTrades === 0 ? (
					<>
						<NoClosedTrades />
						{data.months.length > 0 && (
							<MonthReturns
								months={data.months}
								hasAdjustments={data.hasAdjustments}
							/>
						)}
					</>
				) : (
					<div className="space-y-4">
						<Breakdown data={data} />
						<SessionsChanged />
						<div className="grid gap-4 lg:auto-cols-fr lg:grid-flow-col">
							{/* Without an R, the block by session below says how a trade gets one. */}
							{data.withR > 0 && (
								<SpreadChart
									bars={data.spread}
									closedTrades={data.closedTrades}
								/>
							)}
							<FigureOverTime overTime={data.overTime} />
						</div>
						<SessionHeatmap
							cells={data.cells}
							sessions={data.sessions}
							withR={data.withR}
							closedTrades={data.closedTrades}
						/>
						<PerformanceMore data={data} />
					</div>
				)
			}
		</InsightQuery>
	);
}
