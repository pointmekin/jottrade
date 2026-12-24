import { useEffect } from "react";

const FIELD =
	"input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='combobox']";
const OVERLAY =
	"[role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox']";

function isLogTradeShortcut(event: KeyboardEvent) {
	return (
		event.key.toLowerCase() === "n" &&
		!event.metaKey &&
		!event.ctrlKey &&
		!event.altKey &&
		!event.isComposing &&
		!event.repeat &&
		!event.defaultPrevented &&
		!(event.target instanceof Element && event.target.closest(FIELD)) &&
		!document.querySelector(OVERLAY)
	);
}

/** N, when no field has focus and nothing is open over the page. */
export function useLogTradeShortcut(onLogTrade: () => void) {
	useEffect(() => {
		const handleKey = (event: KeyboardEvent) => {
			if (!isLogTradeShortcut(event)) return;
			event.preventDefault();
			onLogTrade();
		};
		document.addEventListener("keydown", handleKey);
		return () => document.removeEventListener("keydown", handleKey);
	}, [onLogTrade]);
}
