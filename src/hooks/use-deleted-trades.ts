import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidateTradeQueries, QueryKey } from "@/lib/query-keys";
import { type DeletedTrade, tradeName } from "@/lib/trade-bin";
import {
	deleteTradeForGood,
	getDeletedTrades,
	restoreDeletedTrade,
} from "@/server/tradeBinActions";

export function useDeletedTrades() {
	return useQuery({
		queryKey: [QueryKey.DeletedTrades],
		queryFn: () => getDeletedTrades(),
	});
}

/** Tells the result in a message, because "Undo" is pressed when the page of the trade is closed. */
export function useRestoreTrade() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id }: Pick<DeletedTrade, "id" | "symbol" | "side">) =>
			restoreDeletedTrade({ data: { id } }),
		onSuccess: (_result, trade) => {
			void invalidateTradeQueries(queryClient);
			toast.success(`${tradeName(trade)} restored`);
		},
		onError: (error, trade) => {
			void queryClient.invalidateQueries({
				queryKey: [QueryKey.DeletedTrades],
			});
			toast.error(`${tradeName(trade)} was not restored`, {
				description: `${error.message} Look in Settings, Your data, Deleted trades.`,
			});
		},
	});
}

export function useDeleteForGood() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id }: Pick<DeletedTrade, "id" | "symbol" | "side">) =>
			deleteTradeForGood({ data: { id } }),
		onSuccess: (_result, trade) => {
			void invalidateTradeQueries(queryClient);
			toast.success(`${tradeName(trade)} deleted for good`);
		},
		onError: (error, trade) => {
			void queryClient.invalidateQueries({
				queryKey: [QueryKey.DeletedTrades],
			});
			toast.error(`${tradeName(trade)} was not deleted for good`, {
				description: error.message,
			});
		},
	});
}
