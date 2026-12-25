import { BarTable } from "@/components/insights/bar-table";
import { HabitAction } from "@/components/insights/habit-action";
import { InsightSection } from "@/components/insights/insight-section";
import { habitRule, habitSearch } from "@/lib/habits";
import type { HabitInsights } from "@/server/getInsights";

export function HabitsTable({ data }: { data: HabitInsights }) {
	const { habits, withMistake, closedTrades, usualRisk } = data;
	return (
		<InsightSection
			title="Results by mistake"
			detail={
				withMistake < closedTrades &&
				`${withMistake} of ${closedTrades} closed trades have a mistake set.`
			}
		>
			{habits.length === 0 ? (
				<p className="text-sm text-muted-foreground">
					No mistakes here. Set one on a trade to see what those trades came to.
				</p>
			) : (
				<>
					<BarTable
						label="Results by mistake"
						groupHead="Mistake"
						countHead="Times"
						rows={habits}
						searchOf={habitSearch}
						actionOf={(row) => (
							<HabitAction
								row={row}
								rule={habitRule(row.key, usualRisk)}
								search={habitSearch(row.key)}
							/>
						)}
					/>
					<p className="text-xs text-muted-foreground">
						A trade can be in more than one row, so the rows do not add up.
					</p>
				</>
			)}
		</InsightSection>
	);
}
