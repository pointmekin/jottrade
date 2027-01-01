import { useState } from "react";
import { BarTable } from "@/components/insights/bar-table";
import { InsightSection } from "@/components/insights/insight-section";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { InsightGroup } from "@/lib/insight-groups";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { sessionsText } from "@/lib/trading-session";
import type { PerformanceInsights } from "@/server/getInsights";

const SHOWN = 10;

const VIEWS = {
	[ChartGroup.Strategy]: "Strategy",
	[ChartGroup.Symbol]: "Symbol",
	[ChartGroup.Session]: "Session",
	[ChartGroup.Weekday]: "Weekday",
	[ChartGroup.Side]: "Side",
} as const;

type View = keyof typeof VIEWS;

const rowsOf = (data: PerformanceInsights): Record<View, InsightGroup[]> => ({
	[ChartGroup.Strategy]: data.byStrategy,
	[ChartGroup.Symbol]: data.bySymbol,
	[ChartGroup.Session]: data.bySession,
	[ChartGroup.Weekday]: data.byWeekday,
	[ChartGroup.Side]: data.bySide,
});

function noteOf(view: View, { sessions }: PerformanceInsights) {
	if (view === ChartGroup.Session)
		return `By the time of entry: ${sessionsText(sessions)}. All other times are in Other.`;
	if (view === ChartGroup.Weekday) return "By the day a trade closed.";
	return undefined;
}

/** The result of the period by one attribute of the trades. */
export function Breakdown({ data }: { data: PerformanceInsights }) {
	const [view, setView] = useState<View>(ChartGroup.Strategy);
	const [showsAll, setShowsAll] = useState(false);
	const rows = rowsOf(data)[view];
	const note = noteOf(view, data);
	const shown = showsAll ? rows : rows.slice(0, SHOWN);
	return (
		<InsightSection
			title="Where your result comes from"
			actions={
				<div className="max-w-full overflow-x-auto [scrollbar-width:none]">
					<SegmentedControl<View>
						label="Group the result by"
						options={VIEWS}
						value={view}
						onChange={(next) => {
							setView(next);
							setShowsAll(false);
						}}
						className="w-max bg-transparent p-0"
					/>
				</div>
			}
		>
			<BarTable
				label={`Result by ${VIEWS[view].toLowerCase()}`}
				groupHead={VIEWS[view]}
				rows={shown}
				searchOf={(key) => drillDownSearch(view, key)}
			/>
			{rows.length > SHOWN && (
				<Button
					variant="ghost"
					size="sm"
					aria-expanded={showsAll}
					onClick={() => setShowsAll(!showsAll)}
				>
					{showsAll ? `Show ${SHOWN}` : `Show all ${rows.length}`}
				</Button>
			)}
			{note && <p className="text-xs text-muted-foreground">{note}</p>}
		</InsightSection>
	);
}
