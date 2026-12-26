import { type RefObject, useEffect } from "react";

/** Keeps a full-height element in the part of the screen that the phone keyboard leaves free. */
export function useAboveKeyboard(ref: RefObject<HTMLElement | null>) {
	useEffect(() => {
		const view = window.visualViewport;
		if (!view) return;
		const place = () => {
			// A zoomed page has a small view too, and must stay as it is.
			if (!ref.current || view.scale !== 1) return;
			ref.current.style.height = `${view.height}px`;
			ref.current.style.top = `${view.offsetTop}px`;
		};
		place();
		view.addEventListener("resize", place);
		view.addEventListener("scroll", place);
		return () => {
			view.removeEventListener("resize", place);
			view.removeEventListener("scroll", place);
		};
	}, [ref]);
}
