import { Check } from "lucide-react";
import { useId } from "react";
import { useTradeMistake } from "@/hooks/use-trade-mistake";
import {
	MISTAKES,
	mistakeLabel,
	mistakeMeaning,
	type Trade,
} from "@/lib/trade";
import { cn } from "@/lib/utils";
import { MistakeMeanings } from "./mistake-meanings";

/** One mistake per trade. Pressing the chosen one removes it. */
export function TradeMistakes({
	trade,
	hasHint = true,
}: {
	trade: Trade;
	/** False where the page explains the mistakes once for all its trades. */
	hasHint?: boolean;
}) {
	const hintId = useId();
	const { stored, chosen, choose, error, isOffline } = useTradeMistake(trade);
	// An import can hold a word that is not on the list, or the new name of one that is.
	const words = MISTAKES.includes(stored)
		? MISTAKES
		: [
				...(stored ? [stored] : []),
				...MISTAKES.filter(
					(word) => mistakeLabel(word) !== mistakeLabel(stored),
				),
			];
	return (
		<div>
			<fieldset aria-describedby={hasHint ? hintId : undefined}>
				<legend className="text-sm font-medium">Did you make a mistake?</legend>
				{hasHint && (
					<p
						id={hintId}
						className="mt-0.5 text-sm text-pretty text-muted-foreground"
					>
						Choose the main one, or none. Insights shows what each costs you.
					</p>
				)}
				<div className="mt-2 flex flex-wrap gap-1.5">
					{words.map((word) => (
						<button
							key={word}
							type="button"
							aria-pressed={chosen === word}
							title={mistakeMeaning(word)}
							onClick={() => choose(chosen === word ? "" : word)}
							className={cn(
								"inline-flex h-7 items-center gap-1 rounded-md border border-input bg-field px-2.5 text-sm transition-colors hover:bg-pressed pointer-coarse:h-10 pointer-coarse:px-3",
								chosen === word &&
									"border-warning bg-warning-wash text-foreground hover:bg-warning-wash",
							)}
						>
							{chosen === word && (
								<Check aria-hidden className="size-3.5 text-warning" />
							)}
							{mistakeLabel(word)}
						</button>
					))}
				</div>
				{mistakeMeaning(chosen) && (
					<p className="mt-2 text-sm text-muted-foreground">
						{`${mistakeLabel(chosen)}: ${mistakeMeaning(chosen)}`}
					</p>
				)}
			</fieldset>
			{hasHint && (
				<div className="mt-2">
					<MistakeMeanings />
				</div>
			)}
			{isOffline && (
				<output className="mt-1 block text-sm text-warning">
					You are offline. The mistake is not saved yet.
				</output>
			)}
			{error && (
				<p role="alert" className="mt-1 text-sm text-warning">
					The mistake was not saved. {error.message}
				</p>
			)}
		</div>
	);
}
