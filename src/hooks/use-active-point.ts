import { type KeyboardEvent, type PointerEvent, useState } from "react";

/** The point under the pointer, or the one that the arrow keys chose. `indexAt` takes a place from 0 to 1. */
export function useActivePoint<T>(
	points: T[],
	indexAt: (points: T[], x: number) => number,
) {
	const [active, setActive] = useState<number | null>(null);
	const last = points.length - 1;
	const move = (event: PointerEvent<HTMLDivElement>) => {
		const box = event.currentTarget.getBoundingClientRect();
		setActive(indexAt(points, (event.clientX - box.left) / box.width));
	};
	const clear = () => setActive(null);
	const onKeyDown = (event: KeyboardEvent) => {
		const from = active ?? last;
		const next: Record<string, number | null> = {
			ArrowLeft: Math.max(0, from - 1),
			ArrowRight: Math.min(last, from + 1),
			Home: 0,
			End: last,
			Escape: null,
		};
		if (!(event.key in next)) return;
		event.preventDefault();
		setActive(next[event.key]);
	};
	return {
		// A shorter period can leave the chosen point behind.
		index: active === null ? null : Math.min(active, last),
		last,
		handlers: {
			onKeyDown,
			onPointerMove: move,
			onPointerDown: move,
			onPointerLeave: clear,
			onBlur: clear,
		},
	};
}
