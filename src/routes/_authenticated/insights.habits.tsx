import { createFileRoute } from "@tanstack/react-router";
import { HabitsMore } from "@/components/insights/habits-more";
import { HabitsTable } from "@/components/insights/habits-table";
import { InsightQuery } from "@/components/insights/insight-query";
import { NoClosedTrades } from "@/components/insights/no-closed-trades";
import { SkipHabits } from "@/components/insights/skip-habits";
import { useHabitInsights } from "@/hooks/use-insights";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/insights/habits")({
	head: pageTitle("Habits"),
	component: HabitsPage,
});

function HabitsPage() {
	const query = useHabitInsights();
	return (
		<InsightQuery query={query} name="habits">
			{(data) =>
				data.closedTrades === 0 ? (
					<NoClosedTrades />
				) : (
					<div className="space-y-4">
						<SkipHabits data={data} />
						<HabitsTable data={data} />
						<HabitsMore data={data} />
					</div>
				)
			}
		</InsightQuery>
	);
}
