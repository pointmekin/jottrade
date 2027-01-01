import {
	type QueryClient,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import {
	BROKER_SYNC_STALE_MS,
	BrokerConnectionStatus,
	type BrokerSyncResult,
	describeSync,
} from "@/lib/broker-connection";
import {
	invalidateAccountEntryQueries,
	invalidateTradeQueries,
	QueryKey,
} from "@/lib/query-keys";
import {
	getBrokerConnections,
	getOpenPosition,
	syncBroker,
	syncStaleBrokers,
} from "@/server/brokerActions";

export function useBrokerConnections() {
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	return useQuery({
		queryKey: [QueryKey.BrokerConnections, userId],
		queryFn: () => getBrokerConnections(),
		enabled: Boolean(userId),
	});
}

/** The last price of an open trade. Null once the trade is closed. */
export function useOpenPosition(
	portfolioId: number,
	tradeId: number,
	enabled = true,
) {
	return useQuery({
		queryKey: [QueryKey.OpenPosition, portfolioId, tradeId],
		queryFn: () => getOpenPosition({ data: { portfolioId, tradeId } }),
		enabled,
	});
}

function refreshAfterSync(
	queryClient: QueryClient,
	results: BrokerSyncResult[],
) {
	queryClient.invalidateQueries({ queryKey: [QueryKey.OpenPosition] });
	queryClient.invalidateQueries({ queryKey: [QueryKey.HomeToday] });
	if (results.some((result) => describeSync(result) !== null)) {
		invalidateTradeQueries(queryClient);
		invalidateAccountEntryQueries(queryClient);
		return;
	}
	queryClient.invalidateQueries({ queryKey: [QueryKey.BrokerConnections] });
}

/** Shows the result of a sync that the user started. */
export function useSyncResult() {
	const queryClient = useQueryClient();
	return (result: BrokerSyncResult) => {
		refreshAfterSync(queryClient, [result]);
		if (result.error) toast.error(result.error);
		else toast.success(describeSync(result) ?? "Already up to date");
	};
}

export function useSyncBroker() {
	const showResult = useSyncResult();
	// `useSyncResult` refreshes the queries.
	// react-doctor-disable-next-line react-doctor/query-mutation-missing-invalidation
	return useMutation({
		mutationFn: (connectionId: number) =>
			syncBroker({ data: { connectionId } }),
		onSuccess: showResult,
		onError: (error) => toast.error(error.message),
	});
}

/** Keeps the connected accounts current while the app is open. It is a query for its interval and its cache. */
export function useBrokerAutoSync() {
	const { data: session } = authClient.useSession();
	const queryClient = useQueryClient();
	const connections = useBrokerConnections();
	const isConnected = connections.data?.some(
		({ status, isArchived }) =>
			status === BrokerConnectionStatus.Active && !isArchived,
	);
	useQuery({
		queryKey: [QueryKey.BrokerAutoSync, session?.user.id],
		queryFn: async () => {
			const results = await syncStaleBrokers();
			if (results.length) refreshAfterSync(queryClient, results);
			for (const result of results) {
				const message = describeSync(result);
				if (message) toast.success(message);
			}
			return results.length;
		},
		enabled: Boolean(isConnected),
		staleTime: BROKER_SYNC_STALE_MS,
		refetchInterval: BROKER_SYNC_STALE_MS,
		retry: false,
	});
}
