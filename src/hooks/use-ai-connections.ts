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
export const useAllowAiConnection = () =>
	useMutation({
		mutationFn: (data: ConnectChoice) => allowAiConnection({ data }),
	});

export const useRefuseAiConnection = () =>
	useMutation({
		mutationFn: (request: string) => refuseAiConnection({ data: { request } }),
	});
