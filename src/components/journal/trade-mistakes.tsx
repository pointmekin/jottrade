import { ChevronDown } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useTradeMistakes } from "@/hooks/use-trade-mistakes";
import { mistakesOnCard } from "@/lib/catch-up";
import {
	isSameMistake,
	MISTAKES,
	mistakeLabel,
	mistakeMeaning,
	type Trade,
} from "@/lib/trade";
import { mistakeClass } from "./mistake-class";

/** Every mistake of a trade. A press adds one or takes it away. */
export function TradeMistakes({
	trade,
	isShort = false,
}: {
	trade: Trade;
	/** Five of them, and a button that opens the others in place. */
	isShort?: boolean;
}) {
	const id = useId();
	const [isAll, setIsAll] = useState(!isShort);
	const list = useRef<HTMLDivElement>(null);
	const { stored, chosen, isChosen, toggle, error, isOffline } =
		useTradeMistakes(trade);
	const [explained, setExplained] = useState<string>();
	// An import can hold a word that is not on the list, or the new name of one that is.
	const all = [
		...stored.filter((word) => !MISTAKES.includes(word)),
		...MISTAKES.filter(
			(word) =>
				stored.includes(word) ||
				!stored.some((one) => isSameMistake(one, word)),
		),
	];
	// One that the trader takes away keeps its place, so a second press brings it back.
	const [first] = useState(chosen);
	const { words, moreCount } = mistakesOnCard(
		all,
		[...new Set([...first, ...chosen])],
		isAll,
	);
	const openAll = () => {
		setIsAll(true);
		// "4 more" goes away, so the focus moves to the first one that it opened.
		requestAnimationFrame(() =>
			list.current
				?.querySelectorAll("button")
				[words.length]?.focus({ preventScroll: true }),
		);
	};
	const shown = explained ?? words.find(isChosen);
	const meaning = shown && mistakeMeaning(shown);
	return (
		<div>
			<fieldset>
				<legend className="text-sm font-medium">Did you make a mistake?</legend>
				<div ref={list} className="mt-2 flex flex-wrap gap-1.5">
					{words.map((word, index) => (
						<button
							key={word}
							type="button"
							aria-pressed={isChosen(word)}
							aria-describedby={
								mistakeMeaning(word) ? `${id}-${index}` : undefined
							}
							onClick={() => {
								setExplained(word);
								toggle(word);
							}}
							onPointerEnter={() => setExplained(word)}
							onPointerLeave={() => setExplained(undefined)}
							onFocus={() => setExplained(word)}
							onBlur={() => setExplained(undefined)}
							className={mistakeClass(isChosen(word))}
						>
							{mistakeLabel(word)}
						</button>
					))}
					{moreCount > 0 && (
						<Button
							variant="ghost"
							className="h-7 gap-1 px-2"
							onClick={openAll}
						>
							{`${moreCount} more`}
							<ChevronDown aria-hidden strokeWidth={1.5} className="size-4" />
						</Button>
					)}
				</div>
				<div hidden>
					{words.map((word, index) => (
						<span key={word} id={`${id}-${index}`}>
							{mistakeMeaning(word)}
						</span>
					))}
				</div>
				{/* The room for a meaning is always there, so nothing below it moves. */}
				<p
					aria-hidden
					className="mt-2 -mb-3 min-h-9 text-sm text-pretty text-muted-foreground"
				>
					{meaning && (
						<span
							key={shown}
							className="block animate-in fade-in slide-in-from-bottom-1 duration-150"
						>
							<span className="text-foreground">{mistakeLabel(shown)}.</span>{" "}
							{meaning}
						</span>
					)}
				</p>
			</fieldset>
			{isOffline && (
				<output className="mt-1 block text-sm text-warning">
					You are offline. The mistakes are not saved yet.
				</output>
			)}
			{error && (
				<p role="alert" className="mt-1 text-sm text-warning">
					The mistakes were not saved. {error.message}
				</p>
			)}
		</div>
	);
}
