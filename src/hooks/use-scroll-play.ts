import { useState } from "react";
import { type ScrollPart, useScrollProgress } from "./use-scroll-progress";

/**
 * A value that the scroll plays, until the visitor takes it over. From then on it is theirs, and
 * the scroll leaves it alone.
 */
export function useScrollPlay<Value, Element extends HTMLElement = HTMLElement>(
	part: ScrollPart,
	valueAt: (progress: number) => Value,
) {
	const [played, setPlayed] = useState(() => valueAt(1));
	const [taken, setTaken] = useState<{ value: Value }>();
	const scene = useScrollProgress<Element>(part, (progress) =>
		setPlayed(valueAt(progress)),
	);
	return {
		scene,
		value: taken ? taken.value : played,
		isTaken: Boolean(taken),
		take: (value: Value) => setTaken({ value }),
	};
}
