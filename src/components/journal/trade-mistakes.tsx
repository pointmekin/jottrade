import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateTradeQueries } from "@/lib/query-keys";
import type { Trade } from "@/lib/trade";
import { cn } from "@/lib/utils";
import { updateTrade } from "@/server/tradeActions";

const MISTAKES = [
	"FOMO",
	"Revenge Trading",
	"Oversize Position",
	"Early Exit",
	"Late Exit",
	"No Trading Plan",
	"Moved Stop Loss",
];
/** The old form stored this value for "None". */
const NO_MISTAKE = "__none__";

const mistakeOf = (value: string | null | undefined) =>
	value && value !== NO_MISTAKE ? value : "";

/** One mistake per trade, as plain words. Pressing the chosen one removes it. */
export function TradeMistakes({ trade }: { trade: Trade }) {
	const queryClient = useQueryClient();
	const save = useMutation({
		mutationFn: (mistake: string) =>
			updateTrade({
				data: { id: trade.id, expectedRevision: trade.editRevision, mistake },
			}),
		onSuccess: () => invalidateTradeQueries(queryClient),
	});
	const stored = mistakeOf(trade.mistake);
	const chosen = save.isPending ? save.variables : stored;
	// An import or an older version can hold a word that is not on the list.
	const words =
		stored && !MISTAKES.includes(stored) ? [stored, ...MISTAKES] : MISTAKES;
	return (
		<div>
			<fieldset className="-ml-[7px] flex flex-wrap gap-0.5">
				<legend className="sr-only">Mistake</legend>
				{words.map((word) => (
					<button
						key={word}
						type="button"
						aria-pressed={chosen === word}
						aria-disabled={save.isPending}
						onClick={() => {
							if (!save.isPending) save.mutate(chosen === word ? "" : word);
						}}
						className={cn(
							"h-6 rounded-md px-[7px] text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground pointer-coarse:h-9 pointer-coarse:px-2.5 pointer-coarse:text-sm",
							chosen === word && "bg-pressed text-foreground hover:bg-pressed",
						)}
					>
						{word}
					</button>
				))}
			</fieldset>
			{save.isPaused && (
				<output className="mt-1 block text-sm text-warning">
					You are offline. The mistake is not saved yet.
				</output>
			)}
			{save.isError && (
				<p role="alert" className="mt-1 text-sm text-warning">
					The mistake was not saved. {save.error.message}
				</p>
			)}
		</div>
	);
}
