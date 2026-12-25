import { useState } from "react";
import { useDailyResults } from "@/hooks/use-daily-results";
import { useDayClock } from "@/hooks/use-day-clock";
import { useStripDraft } from "@/hooks/use-strip-draft";
import type { ScopeSearch } from "@/lib/journal-search";
import {
	heldRequest,
	monthRange,
	rangeLabel,
	type StripRequest,
	StripUnit,
	stripDays,
	summarizeDays,
} from "@/lib/period-strip";
import { tradingDay } from "@/lib/trading-day";
import { emptyStripText } from "./empty-strip-text";
import { StripLayout, StripStatus } from "./strip-layout";
import { StripTrack } from "./strip-track";

/** The strip on Calendar. It picks a month for that page and leaves the period alone. */
export function MonthStrip({
	search,
	year,
	month,
	onMonthChange,
}: {
	search: ScopeSearch;
	year: number;
	month: number;
	onMonthChange: (
		year: number,
		month: number,
		options: { replace: boolean },
	) => void;
}) {
	const [held, setHeld] = useState<StripRequest>();
	const clock = useDayClock();
	const today = tradingDay(new Date(), clock);
	const chosen = monthRange(year, month, today);
	const { from, to } = heldRequest(held, chosen, today);
	// Whole months only: a month that starts before the strip would move it under the pointer.
	const request = { from: from && `${from.slice(0, 7)}-01`, to };
	const query = useDailyResults(search, request, clock);
	const days = stripDays(request, query.results);
	const draft = useStripDraft(chosen, (range, options) => {
		setHeld(request);
		const [nextYear, nextMonth] = range.from.split("-").map(Number);
		onMonthChange(nextYear, nextMonth, options);
	});
	const dates = rangeLabel(draft.shown, today);
	return (
		<StripLayout
			dates={<p className="text-sm">{dates}</p>}
			status={
				<StripStatus
					query={query}
					trades={summarizeDays(query.results, draft.shown).trades}
				/>
			}
			track={
				<StripTrack
					label="Month. Press a month, or use the arrow keys"
					valueText={dates}
					unit={StripUnit.Month}
					days={days}
					results={query.results}
					today={today}
					draft={draft}
					isLoading={query.isLoading}
					emptyText={emptyStripText(query)}
				/>
			}
		/>
	);
}
