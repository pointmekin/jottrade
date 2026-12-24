import { useState } from "react";
import { BarTable } from "@/components/insights/bar-table";
import { InsightSection } from "@/components/insights/insight-section";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { InsightGroup } from "@/lib/insight-groups";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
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

const NOTES: Partial<Record<View, string>> = {
	[ChartGroup.Session]:
		"By the time of entry in UTC: Asia 00:00 to 08:00, London 08:00 to 13:00, New York 13:00 to 21:00.",
	[ChartGroup.Weekday]: "By the day a trade closed.",
};

/** The result of the period by one attribute of the trades. */
export function Breakdown({ data }: { data: PerformanceInsights }) {
	const [view, setView] = useState<View>(ChartGroup.Strategy);
	const [showsAll, setShowsAll] = useState(false);
	const rows = rowsOf(data)[view];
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
			{NOTES[view] && (
				<p className="text-xs text-muted-foreground">{NOTES[view]}</p>
			)}
		</InsightSection>
	);
}
