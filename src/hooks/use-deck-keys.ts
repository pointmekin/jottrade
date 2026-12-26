import { useEffect } from "react";
import type { CatchUpDeck } from "@/hooks/use-catch-up-deck";
import { useLatest } from "@/hooks/use-latest";
import { CatchUpAnswer } from "@/lib/catch-up";

const isTyping = (target: EventTarget | null) =>
	target instanceof Element &&
	target.closest(
		"input, textarea, select, [contenteditable], [role=dialog]",
	) !== null;

/** → reviewed, ← later, U undo, C note, 1 to 9 a mistake. */
export function useDeckKeys({
	give,
	undo,
	write,
	card,
	isWriting,
}: CatchUpDeck) {
	const press = useLatest((event: KeyboardEvent) => {
		if (isWriting || event.defaultPrevented || isTyping(event.target)) return;
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const actions: Record<string, () => void> = {
			ArrowRight: () => give(CatchUpAnswer.Reviewed),
			ArrowLeft: () => give(CatchUpAnswer.Later),
			u: undo,
			c: write,
		};
		const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
		const action = /^[1-9]$/.test(key)
			? () => card.current?.toggleMistake(Number(key) - 1)
			: actions[key];
		if (!action) return;
		event.preventDefault();
		if (!event.repeat) action();
	});
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => press.current(event);
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [press]);
}
