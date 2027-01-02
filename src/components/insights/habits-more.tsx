import { useSearch } from "@tanstack/react-router";
import { SessionFindings } from "@/components/dashboard/session-findings";
import { SizingFinding } from "@/components/dashboard/sizing-finding";
import { TagFindings } from "@/components/dashboard/tag-findings";
import { BarTable } from "@/components/insights/bar-table";
import { HabitAction } from "@/components/insights/habit-action";
import { InsightQuery } from "@/components/insights/insight-query";
import { InsightSection } from "@/components/insights/insight-section";
import { SessionsChanged } from "@/components/insights/sessions-changed";
import { useDashboardAnalytics } from "@/hooks/use-dashboard-analytics";
import { useScopeSearch } from "@/hooks/use-scope-search";
import { groupRule } from "@/lib/habits";
import type { InsightGroup } from "@/lib/insight-groups";
import { type HabitGroup, INSIGHT_FOOTER } from "@/lib/insights";
import {
	ChartGroup,
	drillDownSearch,
	habitGroupSearch,
} from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";
import type { HabitInsights } from "@/server/getInsights";

/** The last block of an odd number takes the whole row. */
const TWO_COLUMNS =
	"grid items-start gap-4 lg:grid-cols-2 lg:[&>:last-child:nth-child(odd)]:col-span-2";

function GroupTable({
	title,
	detail,
	groupHead,
	rows,
	empty,
}: {
	title: string;
	detail: string;
	groupHead: string;
	rows: InsightGroup[];
	empty: string;
}) {
	const scope = useScopeSearch();
	return (
		<InsightSection title={title} detail={detail}>
			{rows.length === 0 ? (
				<p className="text-sm text-muted-foreground">{empty}</p>
			) : (
				<BarTable
					label={title}
					groupHead={groupHead}
					rows={rows}
					searchOf={(key) => habitGroupSearch(scope, key)}
					actionOf={(row) => (
						<HabitAction
							row={row}
							rule={groupRule(row.key as HabitGroup)}
							search={habitGroupSearch(scope, row.key)}
						/>
					)}
				/>
			)}
		</InsightSection>
	);
}

const losingAddDetail = (notKnown: number) =>
	[
		"An entry at a worse price than the average entry that was still open, in the same symbol and direction.",
		notKnown > 0 &&
			`Not known for ${plural(notKnown, "trade")}, because a price, a size or a time is missing.`,
	]
		.filter(Boolean)
		.join(" ");

type Advanced = NonNullable<
	ReturnType<typeof useDashboardAnalytics>["advanced"]["data"]
>;

function Findings({ data }: { data: Advanced }) {
	const { findings, insightCoverage, riskMetrics } = data;
	return (
		<>
			<SessionsChanged />
			<SessionFindings scope={findings.scope} sessions={findings.sessions} />
			{data.byTag.length > 0 && (
				<InsightSection
					title="Tags"
					detail={
						insightCoverage.tagged === null
							? "The 10 most used"
							: `The 10 most used. ${insightCoverage.tagged} of ${riskMetrics.closedTrades} closed trades have a tag.`
					}
				>
					<BarTable
						label="Result by tag"
						groupHead="Tag"
						rows={data.byTag}
						searchOf={(key) => drillDownSearch(ChartGroup.Tag, key)}
					/>
					<TagFindings scope={findings.scope} tags={findings.tags} />
				</InsightSection>
			)}
			<div className={TWO_COLUMNS}>
				{findings.sizing ? (
					<SizingFinding sizing={findings.sizing} />
				) : (
					<InsightSection title="Sizing after a loss">
						<p className="text-sm text-muted-foreground">
							Choose one account to see it. Each account has its own size.
						</p>
					</InsightSection>
				)}
				{data.byAdherence.length > 0 && (
					<InsightSection
						title="Plan"
						detail={`Your own answer in review. ${insightCoverage.planChecked} of ${riskMetrics.closedTrades} closed trades have a plan check.`}
					>
						<BarTable
							label="Result by plan adherence"
							groupHead="Plan"
							rows={data.byAdherence}
							searchOf={(key) => drillDownSearch(ChartGroup.Adherence, key)}
						/>
					</InsightSection>
				)}
			</div>
		</>
	);
}

/** What follows the mistakes: the order of the trades, the size, sessions, tags and the plan. */
export function HabitsMore({ data }: { data: HabitInsights }) {
	const search = useSearch({ from: "/_authenticated/insights" });
	const { advanced } = useDashboardAnalytics(search);
	return (
		<>
			<div className={TWO_COLUMNS}>
				<GroupTable
					title="After a win or a loss"
					detail="The first trade that you opened after a trade closed."
					groupHead="Trade"
					rows={data.sequence}
					empty="No trades here."
				/>
				<GroupTable
					title="Order in the day"
					detail="By the time of entry, among all trades of its account on that day."
					groupHead="Trade"
					rows={data.dayOrder}
					empty="No trades here."
				/>
				<GroupTable
					title="Wait after a loss"
					detail="The time from the losing exit to your next entry."
					groupHead="Wait"
					rows={data.waits}
					empty="No trade here follows a loss."
				/>
				{(data.losingAdds.rows.length > 0 || data.losingAdds.notKnown > 0) && (
					<GroupTable
						title="Adds to a losing trade"
						detail={losingAddDetail(data.losingAdds.notKnown)}
						groupHead="Trade"
						rows={data.losingAdds.rows}
						empty="No known trade here added to a losing trade."
					/>
				)}
			</div>
			<InsightQuery query={advanced} name="findings">
				{(findings) => <Findings data={findings} />}
			</InsightQuery>
			<p className="text-xs text-muted-foreground">{INSIGHT_FOOTER}</p>
		</>
	);
}
