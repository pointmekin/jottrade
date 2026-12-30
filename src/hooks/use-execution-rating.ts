import {
	type Query,
	useMutation,
	useMutationState,
	useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useIsOnline } from "@/hooks/use-is-online";
import { tradeWriteScope } from "@/hooks/use-trade-mistakes";
import { invalidateTradeQueries, QueryKey } from "@/lib/query-keys";
import type { Trade } from "@/lib/trade";
import { saveExecutionRating } from "@/server/tradeReviewActions";

type Rating = number | null;

/** The rating of a trade with the save that still runs. The same number again takes it away. */
export function useExecutionRating(
	trade: Pick<Trade, "id" | "symbol" | "executionRating">,
) {
	const queryClient = useQueryClient();
	const isShown = useRef(false);
	useEffect(() => {
		isShown.current = true;
		return () => {
			isShown.current = false;
		};
	}, []);
	const mutationKey = ["execution-rating", trade.id];
	const save = useMutation({
		mutationKey,
		// The review of a trade waits for the writes in this scope.
		scope: tradeWriteScope(trade.id),
		mutationFn: (rating: Rating) =>
			saveExecutionRating({ data: { id: trade.id, rating } }),
		onSuccess: async ({ isRatedAfterExit }, executionRating) => {
			// A read that started before the save must not put the old rating back.
			const ofTrade = {
				queryKey: [QueryKey.Trade],
				predicate: (query: Query) => query.queryKey.at(-1) === trade.id,
			};
			await queryClient.cancelQueries(ofTrade);
			queryClient.setQueriesData<Trade | null>(
				ofTrade,
				(cached) => cached && { ...cached, executionRating, isRatedAfterExit },
			);
		},
		onError: (error) => {
			if (!isShown.current)
				toast.error(
					`The rating of ${trade.symbol} was not saved. ${error.message}`,
				);
		},
		onSettled: () => invalidateTradeQueries(queryClient),
	});
	const isOnline = useIsOnline();
	const waiting = useMutationState({
		filters: { mutationKey, status: "pending" },
		select: ({ state }) => ({
			rating: state.variables as Rating,
			isPaused: state.isPaused,
		}),
	});
	const last = waiting.at(-1);
	const rating = last ? last.rating : (trade.executionRating ?? null);
	return {
		rating,
		choose: (value: number) => save.mutate(value === rating ? null : value),
		error: save.error,
		isOffline: !isOnline && waiting.some(({ isPaused }) => isPaused),
	};
}
