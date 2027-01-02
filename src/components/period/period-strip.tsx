import { useState } from "react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useDailyResults } from "@/hooks/use-daily-results";
import { useDayClock } from "@/hooks/use-day-clock";
import { useStripDraft } from "@/hooks/use-strip-draft";
import { type ScopeSearch, toSelection } from "@/lib/journal-search";
import {
	PERIOD_PRESET_LABELS,
	PeriodPreset,
	type PeriodSelection,
} from "@/lib/period";
import {
	clampRange,
	hasWholeDays,
	heldRequest,
	rangeLabel,
	type StripRequest,
	StripUnit,
	sameRange,
	selectedDays,
	stripDays,
	summarizeDays,
	toPeriodSelection,
} from "@/lib/period-strip";
import { tradingDay } from "@/lib/trading-day";
import { emptyStripText } from "./empty-strip-text";
import { PeriodMenu } from "./period-menu";
import { StripLayout, StripStatus } from "./strip-layout";
import { StripTrack } from "./strip-track";

const QUICK_PERIODS = {
	[PeriodPreset.Last7Days]: "1W",
	[PeriodPreset.Last30Days]: "1M",
	[PeriodPreset.Last90Days]: "3M",
	[PeriodPreset.Last180Days]: "6M",
};

export type PeriodChange = (
	selection: PeriodSelection,
	options?: { replace: boolean },
) => void;

/** The one date control: it chooses the days that the page is about. */
export function PeriodStrip({
	search,
	onChange,
}: {
	search: ScopeSearch;
	onChange: PeriodChange;
}) {
	const [held, setHeld] = useState<StripRequest>();
	const clock = useDayClock();
	const today = tradingDay(new Date(), clock);
	const selection = toSelection(search);
	const chosen = selectedDays(selection, today, clock);
	const request = heldRequest(held, chosen, today);
	const query = useDailyResults(search, request, clock);
	const days = stripDays(request, query.results, chosen.from);
	const isAllTime = search.period === PeriodPreset.All;
	const selected = clampRange(
		{ from: chosen.from ?? days.from, to: isAllTime ? days.to : chosen.to },
		days,
	);
	const draft = useStripDraft(selected, (range, options) => {
		// The strip stays still under the pointer, unless the choice starts before its first day.
		setHeld(range.from < days.from ? undefined : request);
		onChange(toPeriodSelection(range), options);
	});
	const isLocked = !chosen.from && (query.isLoading || query.isError);
	const isChanging = !sameRange(draft.shown, selected);
	const select = (next: PeriodSelection) => {
		draft.cancel();
		setHeld(undefined);
		onChange(next);
	};

	const dates = rangeLabel(draft.shown, today);
	// The menu and the slider still have the dates of a preset.
	const label =
		search.period === PeriodPreset.Custom || isChanging
			? dates
			: PERIOD_PRESET_LABELS[search.period];
	const hasCount = isChanging || hasWholeDays(selection, clock);
	const { trades } = summarizeDays(query.results, draft.shown);
	return (
		<StripLayout
			dates={
				<PeriodMenu
					label={label}
					preset={search.period}
					shown={{
						...draft.shown,
						from: isLocked ? undefined : draft.shown.from,
					}}
					onSelect={select}
				/>
			}
			status={
				<StripStatus query={query} trades={hasCount ? trades : undefined} />
			}
			track={
				<StripTrack
					label="Period. Drag to choose days, arrow keys to move"
					valueText={dates}
					unit={StripUnit.Day}
					days={days}
					results={query.results}
					today={today}
					draft={draft}
					isLoading={query.isLoading}
					isLocked={isLocked}
					emptyText={emptyStripText(query)}
				/>
			}
			buttons={
				<SegmentedControl<PeriodPreset>
					label="Quick periods"
					options={QUICK_PERIODS}
					value={search.period}
					onChange={(preset) => select({ preset })}
					className="bg-transparent"
				/>
			}
		/>
	);
}
