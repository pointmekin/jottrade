import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { useCurrency } from "@/hooks/use-currency";
import type { StripDraft } from "@/hooks/use-strip-draft";
import type { DailyResults } from "@/lib/calendar-days";
import { formatMoney } from "@/lib/currency";
import {
	type DayRange,
	dayAt,
	dayLabel,
	dragRange,
	monthTicks,
	rangeLength,
	rangePosition,
	StripUnit,
	shiftRange,
} from "@/lib/period-strip";
import { cn } from "@/lib/utils";
import { StripBars } from "./strip-bars";

const HANDLE_REACH_PX = { mouse: 6, touch: 14 };
const BIG_STEP = 5;
const KEY_STEP: Record<string, number> = {
	ArrowLeft: -1,
	ArrowDown: -1,
	ArrowRight: 1,
	ArrowUp: 1,
};

const percent = (position: number) => `${position * 100}%`;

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

function useStripDrag(props: StripTrackProps) {
	const { unit, days, today, draft } = props;
	const drag = useRef<{
		pointerId: number;
		anchor: string;
		hasMoved: boolean;
	}>(undefined);
	const { shown } = draft;

	const dayUnder = (event: PointerEvent<HTMLElement>) => {
		const { left, width } = event.currentTarget.getBoundingClientRect();
		return dayAt((event.clientX - left) / width, days);
	};
	const rangeUnder = (event: PointerEvent<HTMLElement>, anchor: string) =>
		dragRange(anchor, dayUnder(event), unit, today);

	/** The end that stays when the pointer takes the handle of the other end. */
	const oppositeEnd = (event: PointerEvent<HTMLElement>) => {
		if (unit === StripUnit.Month) return undefined;
		const { left, width } = event.currentTarget.getBoundingClientRect();
		const { start, end } = rangePosition(shown, days);
		const x = event.clientX - left;
		const toStart = Math.abs(x - start * width);
		const toEnd = Math.abs(x - end * width);
		const reach =
			event.pointerType === "touch"
				? HANDLE_REACH_PX.touch
				: HANDLE_REACH_PX.mouse;
		if (Math.min(toStart, toEnd) > reach) return undefined;
		return toStart < toEnd ? shown.to : shown.from;
	};

	return {
		dayUnder,
		isActive: () => drag.current !== undefined,
		start: (event: PointerEvent<HTMLElement>) => {
			if (props.isLocked || !event.isPrimary || event.button !== 0) return;
			event.currentTarget.setPointerCapture(event.pointerId);
			const heldEnd = oppositeEnd(event);
			const anchor = heldEnd ?? dayUnder(event);
			drag.current = {
				pointerId: event.pointerId,
				anchor,
				hasMoved: !heldEnd,
			};
			draft.startDrag();
			if (!heldEnd) draft.preview(rangeUnder(event, anchor));
		},
		move: (event: PointerEvent<HTMLElement>) => {
			if (drag.current?.pointerId !== event.pointerId) return;
			drag.current.hasMoved = true;
			draft.preview(rangeUnder(event, drag.current.anchor));
		},
		end: (event: PointerEvent<HTMLElement>) => {
			if (drag.current?.pointerId !== event.pointerId) return;
			const { anchor, hasMoved } = drag.current;
			drag.current = undefined;
			draft.endDrag(hasMoved ? rangeUnder(event, anchor) : undefined);
		},
		cancel: (event: PointerEvent<HTMLElement>) => {
			if (drag.current?.pointerId !== event.pointerId) return;
			drag.current = undefined;
			draft.cancel();
		},
	};
}

function DayTooltip({
	day,
	days,
	results,
	today,
}: Pick<StripTrackProps, "days" | "results" | "today"> & { day: string }) {
	const currency = useCurrency();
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

function MonthLabels({ days }: { days: DayRange }) {
	return (
		<div className="@container pointer-events-none absolute inset-x-0 bottom-0 h-3">
			{monthTicks(days).map(({ day, label, position }, index) => (
				<span
					key={day}
					className={cn(
						"absolute bottom-0 text-[11px] leading-3 whitespace-nowrap text-faint",
						// A label with a year needs twice the room.
						index % 2 && label.length > 3 && "@max-[24rem]:hidden",
					)}
					style={{ left: percent(position) }}
				>
					{label}
				</span>
			))}
		</div>
	);
}

function Selection({ range, days }: { range: DayRange; days: DayRange }) {
	const { start, end } = rangePosition(range, days);
	const veil = "pointer-events-none absolute inset-y-0 bg-background/68";
	const handle =
		"pointer-events-none absolute inset-y-1.5 w-px -translate-x-1/2 bg-muted-foreground group-hover/strip:bg-foreground after:absolute after:top-1/2 after:-left-0.5 after:h-3 after:w-[5px] after:-translate-y-1/2 after:rounded-full after:bg-inherit";
	return (
		<>
			<div className={cn(veil, "left-0")} style={{ width: percent(start) }} />
			<div className={cn(veil, "right-0")} style={{ left: percent(end) }} />
			<div className={handle} style={{ left: percent(start) }} />
			<div className={handle} style={{ left: percent(end) }} />
		</>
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
