import {
	onlineManager,
	type Query,
	useMutation,
	useMutationState,
	useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { invalidateTradeQueries, QueryKey } from "@/lib/query-keys";
import { MISTAKES, mistakeLabel, mistakeOf, type Trade } from "@/lib/trade";
import { cn } from "@/lib/utils";
import { saveTradeMistake } from "@/server/tradeReviewActions";

type MistakeChange = { expected: string[]; mistake: string };

/** One mistake per trade, as plain words. Pressing the chosen one removes it. */
export function TradeMistakes({ trade }: { trade: Trade }) {
	const queryClient = useQueryClient();
	const isShown = useRef(false);
	useEffect(() => {
		isShown.current = true;
		return () => {
			isShown.current = false;
		};
	}, []);
	const mutationKey = ["trade-mistake", trade.id];
	const save = useMutation({
		mutationKey,
		// One after the other, so a second press during a save is not lost.
		scope: { id: mutationKey.join(":") },
		mutationFn: (change: MistakeChange) =>
			saveTradeMistake({ data: { id: trade.id, ...change } }),
		onSuccess: async (_, { mistake }) => {
			// A read that started before the save must not put the old mistake back.
			const ofTrade = {
				queryKey: [QueryKey.Trade],
				predicate: (query: Query) => query.queryKey.at(-1) === trade.id,
			};
			await queryClient.cancelQueries(ofTrade);
			queryClient.setQueriesData<Trade | null>(
				ofTrade,
				(cached) => cached && { ...cached, mistake },
			);
		},
		onError: (error) => {
			if (!isShown.current)
				toast.error(
					`The mistake of ${trade.symbol} was not saved. ${error.message}`,
				);
		},
		onSettled: () => invalidateTradeQueries(queryClient),
	});
	// A save behind another one is paused too, so the pause alone does not mean offline.
	const isOnline = useSyncExternalStore(
		(onChange) => onlineManager.subscribe(onChange),
		() => onlineManager.isOnline(),
		() => true,
	);
	// Also the saves that started before the trader went to another trade and came back.
	const waiting = useMutationState({
		filters: { mutationKey, status: "pending" },
		select: ({ state }) => ({
			mistake: (state.variables as MistakeChange).mistake,
			isPaused: state.isPaused,
		}),
	});
	const stored = mistakeOf(trade.mistake);
	const chosen = waiting.at(-1)?.mistake ?? stored;
	const choose = (mistake: string) =>
		save.mutate({
			expected: [trade.mistake ?? "", ...waiting.map((one) => one.mistake)],
			mistake,
		});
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
			{!isOnline && waiting.some(({ isPaused }) => isPaused) && (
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
