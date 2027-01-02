import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { BarTable } from "@/components/insights/bar-table";
import { InsightSection } from "@/components/insights/insight-section";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAccounts } from "@/hooks/use-accounts";
import { useCurrency } from "@/hooks/use-currency";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import type { InsightGroup } from "@/lib/insight-groups";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { LEAD_FIGURE, METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { screenClock } from "@/lib/trading-day";
import { sessionsText } from "@/lib/trading-session";
import { cn } from "@/lib/utils";
import type { PerformanceInsights } from "@/server/getInsights";

const SHOWN = 10;

const VIEWS = {
	[ChartGroup.Strategy]: "Strategy",
	[ChartGroup.Symbol]: "Symbol",
	[ChartGroup.Session]: "Session",
	[ChartGroup.Weekday]: "Weekday",
	[ChartGroup.EntryHour]: "Hour",
	[ChartGroup.Side]: "Side",
} as const;

type View = keyof typeof VIEWS;

const rowsOf = (data: PerformanceInsights): Record<View, InsightGroup[]> => ({
	[ChartGroup.Strategy]: data.byStrategy,
	[ChartGroup.Symbol]: data.bySymbol,
	[ChartGroup.Session]: data.bySession,
	[ChartGroup.Weekday]: data.byWeekday,
	[ChartGroup.EntryHour]: data.byEntryHour,
	[ChartGroup.Side]: data.bySide,
});

function HourNote() {
	const { timeZone } = useDayClock();
	const { group } = useAccounts();
	const zones = new Set(
		group?.accounts.map((account) => screenClock(account).timeZone),
	);
	return zones.size > 1
		? "Clock hours in the time zone of each account"
		: `Clock hours in ${timeZone}`;
}

function ViewNote({
	view,
	sessions,
}: Pick<PerformanceInsights, "sessions"> & { view: View }) {
	if (view === ChartGroup.Session)
		return (
			<>
				{`By the time of entry: ${sessionsText(sessions)}. All other times are in Other. `}
				<Link
					to="/settings/sessions"
					className="underline underline-offset-4 hover:text-foreground"
				>
					Change sessions
				</Link>
			</>
		);
	if (view === ChartGroup.Weekday) return "By the day a trade closed.";
	if (view === ChartGroup.EntryHour) return <HourNote />;
	return null;
}

/** The result of the period by one attribute of the trades. */
export function Breakdown({ data }: { data: PerformanceInsights }) {
	const [view, setView] = useState<View>(ChartGroup.Strategy);
	const [showsAll, setShowsAll] = useState(false);
	const rows = rowsOf(data)[view];
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const total = rows.reduce((sum, { totalPnl }) => sum + totalPnl, 0);
	const shown = showsAll ? rows : rows.slice(0, SHOWN);
	return (
		<InsightSection
			title="Where your result comes from"
			actions={
				<div className="max-w-full overflow-x-auto max-sm:w-full [scrollbar-width:none]">
					<SegmentedControl<View>
						label="Group the result by"
						options={VIEWS}
						value={view}
						onChange={(next) => {
							setView(next);
							setShowsAll(false);
						}}
						isWrapped
						className="bg-transparent p-0 sm:w-max"
					/>
				</div>
			}
		>
			<p
				className={cn(
					"font-medium",
					LEAD_FIGURE,
					METRIC_TONE_CLASS[toneOf(total)],
				)}
			>
				{formatMoney(total, currency, { signed: true })}
			</p>
			<BarTable
				label={`Result by ${VIEWS[view].toLowerCase()}`}
				groupHead={view === ChartGroup.EntryHour ? "Entry hour" : VIEWS[view]}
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
			<p className="text-xs text-muted-foreground empty:hidden">
				<ViewNote view={view} sessions={data.sessions} />
			</p>
		</InsightSection>
	);
}
