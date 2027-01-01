import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Breakdown } from "@/components/insights/breakdown";
import { InsightQuery } from "@/components/insights/insight-query";
import { MonthReturns } from "@/components/insights/month-returns";
import { MoreLine } from "@/components/insights/more-line";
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
	const [isOpen, setIsOpen] = useState(false);
	return (
		<InsightQuery query={query} name="performance">
			{(data) =>
				data.closedTrades === 0 ? (
					<>
						<NoClosedTrades />
						{data.months.length > 0 && (
							<MoreLine
								label="Each month"
								isOpen={isOpen}
								onOpenChange={setIsOpen}
							>
								<MonthReturns
									months={data.months}
									hasAdjustments={data.hasAdjustments}
								/>
							</MoreLine>
						)}
					</>
				) : (
					<>
						<Breakdown data={data} />
						<SessionsChanged />
						<div className="grid gap-x-14 gap-y-8 lg:grid-cols-[1.3fr_1fr]">
							<SessionHeatmap
								cells={data.cells}
								sessions={data.sessions}
								withR={data.withR}
								closedTrades={data.closedTrades}
							/>
							<SpreadChart
								bars={data.spread}
								closedTrades={data.closedTrades}
							/>
						</div>
						<MoreLine
							label="Each month, a figure over time, risk, streaks, time held, best and worst trades"
							isOpen={isOpen}
							onOpenChange={setIsOpen}
						>
							<PerformanceMore data={data} />
						</MoreLine>
					</>
				)
			}
		</InsightQuery>
	);
}
