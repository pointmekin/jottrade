import {
	type Query,
	useMutation,
	useMutationState,
	useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useIsOnline } from "@/hooks/use-is-online";
import { invalidateTradeQueries, QueryKey } from "@/lib/query-keys";
import {
	isSameMistake,
	joinMistakes,
	mistakesOf,
	type Trade,
} from "@/lib/trade";
import { saveTradeMistake } from "@/server/tradeReviewActions";

/** `mistake` holds all of them, as `trades.mistake` does. */
type MistakeChange = { expected: string[]; mistake: string };

const mistakeKey = (tradeId: number) => ["trade-mistake", tradeId];

/** Saves in one scope run one after the other, so the review of a trade waits for its mistakes. */
export const tradeWriteScope = (tradeId: number) => ({
	id: mistakeKey(tradeId).join(":"),
});

/** The mistakes of a trade with the saves that still run, so each place that shows it agrees. */
export function useTradeMistakes(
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
	const mutationKey = mistakeKey(trade.id);
	const save = useMutation({
		mutationKey,
		// One after the other, so a second press during a save is not lost.
		scope: tradeWriteScope(trade.id),
		mutationFn: (change: MistakeChange) =>
			saveTradeMistake({ data: { id: trade.id, ...change } }),
		onSuccess: async (_, { mistake }) => {
			// A read that started before the save must not put the old mistakes back.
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
					`The mistakes of ${trade.symbol} were not saved. ${error.message}`,
				);
		},
		onSettled: () => invalidateTradeQueries(queryClient),
	});
	// A save behind another one is paused too, so the pause alone does not mean offline.
	const isOnline = useIsOnline();
	// Also the saves that started before the trader went to another trade and came back.
	const waiting = useMutationState({
		filters: { mutationKey, status: "pending" },
		select: ({ state }) => ({
			mistake: (state.variables as MistakeChange).mistake,
			isPaused: state.isPaused,
		}),
	});
	const chosen = mistakesOf(waiting.at(-1)?.mistake ?? trade.mistake);
	const isChosen = (mistake: string) =>
		chosen.some((one) => isSameMistake(one, mistake));
	const toggle = (mistake: string) =>
		save.mutate({
			expected: [trade.mistake ?? "", ...waiting.map((one) => one.mistake)],
			mistake: joinMistakes(
				isChosen(mistake)
					? chosen.filter((one) => !isSameMistake(one, mistake))
					: [...chosen, mistake],
			),
		});
	return {
		stored: mistakesOf(trade.mistake),
		chosen,
		isChosen,
		toggle,
		error: save.error,
		isOffline: !isOnline && waiting.some(({ isPaused }) => isPaused),
	};
}
