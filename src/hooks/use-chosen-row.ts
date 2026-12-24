import { type KeyboardEvent, useRef, useState } from "react";

/** cmdk picks the first row by itself when no value is set. This value means that no row is chosen. */
export const NO_ROW = "no-row";
const MOVE_KEYS = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);
const CTRL_MOVE_KEYS = new Set(["n", "p", "j", "k"]);

export const isMoveKey = (event: KeyboardEvent) =>
	MOVE_KEYS.has(event.key) || (event.ctrlKey && CTRL_MOVE_KEYS.has(event.key));

/** The chosen row: the first one, until the trader moves with a key or the pointer. */
export function useChosenRow(first: string) {
	const [moved, setMoved] = useState<string>();
	const [isPadded, setIsPadded] = useState(false);
	const isMoving = useRef(false);
	const value = moved ?? first;
	const startMove = () => {
		isMoving.current = true;
	};
	const endMove = () => {
		isMoving.current = false;
	};
	return {
		value,
		reset: () => setMoved(undefined),
		/** cmdk moves in the same event handler, so the move ends right after it. */
		moveByKey: () => {
			startMove();
			queueMicrotask(endMove);
		},
		commandProps: {
			// cmdk trims the value, but reads it again only when it changes. The space makes it drop its own pick.
			value: isPadded ? `${value} ` : value,
			/** cmdk also reports a row that it picks itself, for example after a row goes away. */
			onValueChange: (next: string) => {
				if (isMoving.current) setMoved(next);
				else setIsPadded((padded) => !padded);
			},
			onPointerMoveCapture: startMove,
			onPointerMove: endMove,
		},
	};
}
