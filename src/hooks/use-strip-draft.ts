import { useEffect, useRef, useState } from "react";
import { type DayRange, sameRange } from "@/lib/period-strip";

/** The page follows when the choice rests this long, so a drag does not ask the server on every pixel. */
export const REST_MS = 250;

/**
 * The days under the pointer or the arrow keys, before the address has them.
 * One gesture adds one entry to the browser history; its later changes replace it.
 */
export function useStripDraft(
	selected: DayRange,
	onCommit: (range: DayRange, options: { replace: boolean }) => void,
) {
	const [draft, setDraft] = useState<DayRange>();
	const [isDragging, setIsDragging] = useState(false);
	const [synced, setSynced] = useState(selected);
	const [committed, setCommitted] = useState<DayRange>();
	const hasCommitted = useRef(false);
	if (!sameRange(selected, synced)) {
		setSynced(selected);
		// A change from another control wins. The page that follows this strip does not
		// end a newer choice that still waits.
		const isOwnChange = committed && sameRange(selected, committed);
		if (!isOwnChange) setCommitted(undefined);
		if (!isOwnChange && !isDragging) setDraft(undefined);
	}

	const { from, to } = selected;
	const target = useRef(selected);
	useEffect(() => {
		target.current = { from, to };
	}, [from, to]);

	const commit = (range: DayRange) => {
		if (sameRange(range, target.current)) return;
		target.current = range;
		setCommitted(range);
		onCommit(range, { replace: hasCommitted.current });
		hasCommitted.current = true;
	};
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	useEffect(() => {
		if (!draft) clearTimeout(timer.current);
	}, [draft]);

	const shown = draft ?? selected;
	const preview = (range: DayRange) => {
		if (sameRange(range, shown)) return;
		setDraft(range);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => commit(range), REST_MS);
	};

	return {
		shown,
		startDrag: () => {
			hasCommitted.current = false;
			setIsDragging(true);
		},
		preview,
		/** Ends a drag. Without a range, the drag did not change the choice. */
		endDrag: (range?: DayRange) => {
			setIsDragging(false);
			clearTimeout(timer.current);
			if (!range) return setDraft(undefined);
			setDraft(range);
			commit(range);
		},
		/** Drops the choice and its pending commit. */
		cancel: () => {
			clearTimeout(timer.current);
			setIsDragging(false);
			setDraft(undefined);
			target.current = selected;
			setCommitted(undefined);
		},
		step: (range: DayRange) => {
			hasCommitted.current = false;
			preview(range);
		},
	};
}

export type StripDraft = ReturnType<typeof useStripDraft>;
