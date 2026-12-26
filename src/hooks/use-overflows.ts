import { type RefObject, useLayoutEffect, useState } from "react";

/** True while the content of an element is taller than the element. */
export function useOverflows(ref: RefObject<HTMLElement | null>) {
	const [overflows, setOverflows] = useState(false);
	useLayoutEffect(() => {
		const element = ref.current;
		if (!element) return;
		// A part of a pixel is not a reason to scroll.
		const measure = () =>
			setOverflows(element.scrollHeight - element.clientHeight > 1);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		for (const child of element.children) observer.observe(child);
		return () => observer.disconnect();
	}, [ref]);
	return overflows;
}
