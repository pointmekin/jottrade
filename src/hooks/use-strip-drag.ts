import { type PointerEvent, useRef } from "react";
import type { StripDraft } from "@/hooks/use-strip-draft";
import {
	type DayRange,
	dayAt,
	dragRange,
	rangePosition,
	StripUnit,
} from "@/lib/period-strip";

const HANDLE_REACH_PX = { mouse: 6, touch: 14 };

interface StripDragOptions {
	unit: StripUnit;
	days: DayRange;
	today: string;
	draft: StripDraft;
	isLocked?: boolean;
}

/** A drag over the strip, or over one of its two handles. */
export function useStripDrag(props: StripDragOptions) {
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
