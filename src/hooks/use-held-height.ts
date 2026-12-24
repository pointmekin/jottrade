import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * Keeps the last height of an element while its data loads. Without it, a short
 * skeleton makes the page shorter, and the browser pulls a scrolled page up.
 */
export function useHeldHeight<T extends HTMLElement>(isLoading: boolean) {
	const held = useRef<{ element?: T; height: number; isLoading: boolean }>({
		height: 0,
		isLoading,
	});
	useLayoutEffect(() => {
		const { element, height } = held.current;
		held.current.isLoading = isLoading;
		if (element) element.style.minHeight = isLoading ? `${height}px` : "";
	});
	return useCallback((element: T | null) => {
		if (!element) return;
		held.current.element = element;
		// A section can change its height without a render of the page.
		const observer = new ResizeObserver(() => {
			if (!held.current.isLoading) held.current.height = element.offsetHeight;
		});
		observer.observe(element);
		return () => {
			observer.disconnect();
			held.current.element = undefined;
		};
	}, []);
}
