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
import { mistakeOf, type Trade } from "@/lib/trade";
import { saveTradeMistake } from "@/server/tradeReviewActions";

type MistakeChange = { expected: string[]; mistake: string };

/** The mistake of a trade with the saves that still run, so each place that shows it agrees. */
export function useTradeMistake(
	trade: Pick<Trade, "id" | "symbol" | "mistake">,
) {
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
	return {
		stored,
		chosen,
		choose,
		error: save.error,
		isOffline: !isOnline && waiting.some(({ isPaused }) => isPaused),
	};
}
