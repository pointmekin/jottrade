import { useTradeMistake } from "@/hooks/use-trade-mistake";
import { MISTAKES, mistakeLabel, type Trade } from "@/lib/trade";
import { cn } from "@/lib/utils";

/** One mistake per trade, as plain words. Pressing the chosen one removes it. */
export function TradeMistakes({ trade }: { trade: Trade }) {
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
			<fieldset className="-ml-[7px] flex flex-wrap gap-0.5">
				<legend className="sr-only">Mistake</legend>
				{words.map((word) => (
					<button
						key={word}
						type="button"
						aria-pressed={chosen === word}
						onClick={() => choose(chosen === word ? "" : word)}
						className={cn(
							"h-6 rounded-md px-[7px] text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground pointer-coarse:h-9 pointer-coarse:px-2.5 pointer-coarse:text-sm",
							chosen === word && "bg-pressed text-foreground hover:bg-pressed",
						)}
					>
						{mistakeLabel(word)}
					</button>
				))}
			</fieldset>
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
