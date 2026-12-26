import { useRef, useState } from "react";
import { mistakeClass } from "@/components/journal/mistake-class";
import { Button } from "@/components/ui/button";
import type { useTradeMistakes } from "@/hooks/use-trade-mistakes";
import { mistakesOnCard } from "@/lib/catch-up";
import { mistakeLabel } from "@/lib/trade";

/** The five that this trader chooses most. The others open in place. */
export function CardMistakes({
	order,
	mistakes: { chosen, isChosen, toggle, error, isOffline },
}: {
	order: string[];
	mistakes: ReturnType<typeof useTradeMistakes>;
}) {
	const [isAll, setIsAll] = useState(false);
	const list = useRef<HTMLDivElement>(null);
	const { words, moreCount } = mistakesOnCard(order, chosen, isAll);
	const openAll = () => {
		setIsAll(true);
		// "4 more" goes away, so the focus moves to the first one that it opened.
		requestAnimationFrame(() =>
			list.current
				?.querySelectorAll("button")
				[words.length]?.focus({ preventScroll: true }),
		);
	};
	return (
		<fieldset className="min-w-0">
			<legend className="text-sm font-medium">Did you make a mistake?</legend>
			<div ref={list} className="mt-2 flex flex-wrap gap-1.5">
				{words.map((word) => (
					<button
						key={mistakeLabel(word)}
						type="button"
						aria-pressed={isChosen(word)}
						className={mistakeClass(isChosen(word))}
						onClick={() => toggle(word)}
					>
						{mistakeLabel(word)}
					</button>
				))}
				{moreCount > 0 && (
					<Button variant="ghost" className="h-7" onClick={openAll}>
						{`${moreCount} more`}
					</Button>
				)}
			</div>
			{isOffline && (
				<output className="mt-1.5 block text-xs text-warning">
					You are offline. The mistakes are not saved yet.
				</output>
			)}
			{error && (
				<p role="alert" className="mt-1.5 text-xs text-warning">
					The mistakes were not saved. {error.message}
				</p>
			)}
		</fieldset>
	);
}
