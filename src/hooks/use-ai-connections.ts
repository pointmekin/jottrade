import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import type { ConnectChoice } from "@/lib/ai-connection";
import { QueryKey } from "@/lib/query-keys";
import {
	allowAiConnection,
	endAiConnection,
	getAiConnections,
	getConnectRequest,
	refuseAiConnection,
} from "@/server/aiConnectionActions";

const aiConnectionsQuery = queryOptions({
	queryKey: [QueryKey.AiConnections],
	queryFn: () => getAiConnections(),
});

export const useAiConnections = () => useQuery(aiConnectionsQuery);

export function useEndAiConnection() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => endAiConnection({ data: { id } }),
		onSettled: () => client.invalidateQueries(aiConnectionsQuery),
	});
}

/** What the AI tool asks for. Null when the request is too old. */
export const useConnectRequest = (request: string | undefined) =>
	useQuery({
		queryKey: [QueryKey.ConnectRequest, request],
		queryFn: () => (request ? getConnectRequest({ data: { request } }) : null),
		staleTime: Number.POSITIVE_INFINITY,
	});

/** Each answer gives the address that takes the browser back to the AI tool. */
export function useAllowAiConnection() {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (data: ConnectChoice) => allowAiConnection({ data }),
		onSuccess: () => client.invalidateQueries(aiConnectionsQuery),
	});
}

export const useRefuseAiConnection = () =>
	// A refusal saves nothing, so no list is out of date.
	// react-doctor-disable-next-line react-doctor/query-mutation-missing-invalidation
	useMutation({
		mutationFn: (request: string) => refuseAiConnection({ data: { request } }),
	});
