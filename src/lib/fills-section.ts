export const FILLS_SECTION_ID = "fills";

/** Moves the view and the focus to the fills of the trade page. A form above them stays open with its values. */
export function goToFills() {
	const section = document.getElementById(FILLS_SECTION_ID);
	const isReduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
	section?.focus({ preventScroll: true });
	section?.scrollIntoView({ behavior: isReduced ? "auto" : "smooth" });
}
