import { type KeyboardEvent, useState } from "react";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import type { StripDraft } from "@/hooks/use-strip-draft";
import { useStripDrag } from "@/hooks/use-strip-drag";
import type { DailyResults } from "@/lib/calendar-days";
import {
	type DayRange,
	dayLabel,
	percent,
	rangeLength,
	rangePosition,
	type StripUnit,
	shiftRange,
} from "@/lib/period-strip";
import { StripBars } from "./strip-bars";
import { MonthLabels, Selection } from "./strip-marks";

const BIG_STEP = 5;
const KEY_STEP: Record<string, number> = {
	ArrowLeft: -1,
	ArrowDown: -1,
	ArrowRight: 1,
	ArrowUp: 1,
};

interface StripTrackProps {
	label: string;
	valueText: string;
	unit: StripUnit;
	days: DayRange;
	results: DailyResults;
	today: string;
	draft: StripDraft;
	isLoading: boolean;
	/** The first day is not known yet, so a choice would lose the days before it. */
	isLocked?: boolean;
	emptyText?: string;
}

function DayTooltip({
	day,
	days,
	results,
	today,
}: Pick<StripTrackProps, "days" | "results" | "today"> & { day: string }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const result = results[day];
	const position = rangePosition({ from: day, to: day }, days);
	const center = (position.start + position.end) / 2;
	let text = "No trades";
	if (result) text = "No result yet";
	if (result && result.netPnl !== null)
		text = formatMoney(result.netPnl, currency, { signed: true });
	return (
		<div
			aria-hidden="true"
			className="pointer-events-none absolute top-full z-30 mt-1 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md"
			// Moves back by its own share of the width, so it stays inside both edges.
			style={{
				left: percent(center),
				transform: `translateX(-${percent(center)})`,
			}}
		>
			<span className="mr-2 text-muted-foreground">{dayLabel(day, today)}</span>
			<span>{text}</span>
		</div>
	);
}

/** The bars and the slider over them. Dates, trades and buttons are beside it. */
export function StripTrack(props: StripTrackProps) {
	const { label, valueText, unit, days, results, today, draft } = props;
	const [hovered, setHovered] = useState<string>();
	const drag = useStripDrag(props);
	const { shown } = draft;
	const last = days.to > today ? days.to : today;

	const onKeyDown = (event: KeyboardEvent) => {
		const step = KEY_STEP[event.key];
		if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
		event.preventDefault();
		if (props.isLocked) return;
		const steps = event.shiftKey ? step * BIG_STEP : step;
		draft.step(shiftRange(shown, steps, unit, last, today));
	};

	return (
		<div
			role="slider"
			tabIndex={0}
			aria-label={label}
			aria-valuemin={1}
			aria-valuemax={rangeLength(days)}
			aria-valuenow={rangeLength({ from: days.from, to: shown.to })}
			aria-valuetext={valueText}
			aria-busy={props.isLoading}
			className="group/strip relative h-11 cursor-crosshair touch-none rounded-sm select-none md:h-14"
			onKeyDown={onKeyDown}
			onPointerDown={(event) => {
				setHovered(undefined);
				drag.start(event);
			}}
			onPointerMove={(event) => {
				if (drag.isActive()) drag.move(event);
				else if (event.pointerType === "mouse")
					setHovered(drag.dayUnder(event));
			}}
			onPointerUp={drag.end}
			onPointerCancel={drag.cancel}
			onPointerLeave={() => setHovered(undefined)}
		>
			<div className="absolute inset-x-0 top-0 bottom-3.5">
				<StripBars results={results} days={days} />
				<Selection range={shown} days={days} />
				{props.emptyText && (
					<p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
						<span className="bg-background px-2">{props.emptyText}</span>
					</p>
				)}
			</div>
			<MonthLabels days={days} />
			{hovered && (
				<DayTooltip day={hovered} days={days} results={results} today={today} />
			)}
		</div>
	);
}
