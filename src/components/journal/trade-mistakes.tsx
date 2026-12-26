import { useId, useState } from "react";
import { useTradeMistakes } from "@/hooks/use-trade-mistakes";
import {
	isSameMistake,
	MISTAKES,
	mistakeLabel,
	mistakeMeaning,
	type Trade,
} from "@/lib/trade";
import { cn } from "@/lib/utils";

/** Every mistake of a trade. A press adds one or takes it away. */
export function TradeMistakes({ trade }: { trade: Trade }) {
	const id = useId();
	const { stored, isChosen, toggle, error, isOffline } =
		useTradeMistakes(trade);
	const [explained, setExplained] = useState<string>();
	// An import can hold a word that is not on the list, or the new name of one that is.
	const words = [
		...stored.filter((word) => !MISTAKES.includes(word)),
		...MISTAKES.filter(
			(word) =>
				stored.includes(word) ||
				!stored.some((one) => isSameMistake(one, word)),
		),
	];
	const shown = explained ?? words.find(isChosen);
	const meaning = shown && mistakeMeaning(shown);
	return (
		<div>
			<fieldset>
				<legend className="text-sm font-medium">Did you make a mistake?</legend>
				<div className="mt-2 flex flex-wrap gap-1.5">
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
							className={cn(
								"inline-flex h-7 items-center rounded-md bg-field px-2.5 text-sm transition-[background-color,color,box-shadow,scale] duration-150 ease-smooth hover:bg-pressed active:scale-[0.97] pointer-coarse:h-10 pointer-coarse:px-3",
								isChosen(word) &&
									"bg-warning-wash text-warning inset-ring inset-ring-warning/60 hover:bg-warning-wash",
							)}
						>
							{mistakeLabel(word)}
						</button>
					))}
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
