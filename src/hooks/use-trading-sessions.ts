import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryKey } from "@/lib/query-keys";
import type { SessionWindow } from "@/lib/trading-session";
import {
	dismissSessionChange,
	getTradingSessions,
	saveTradingSessions,
} from "@/server/tradingSessionActions";

type SessionSettings = Awaited<ReturnType<typeof getTradingSessions>>;

const SESSIONS_KEY = [QueryKey.TradingSessions];

export function useTradingSessions() {
	return useQuery({
		queryKey: SESSIONS_KEY,
		queryFn: () => getTradingSessions(),
	});
}

export function useSaveSessions() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (sessions: SessionWindow[]) =>
			saveTradingSessions({ data: { sessions } }),
		onSuccess: async (saved) => {
			// A read that started before the save would bring the old list back.
			await queryClient.cancelQueries({ queryKey: SESSIONS_KEY });
			queryClient.setQueryData<SessionSettings>(SESSIONS_KEY, saved);
			// Each list and number under a session filter can change, on every page.
			void queryClient.invalidateQueries();
		},
	});
}

export function useDismissSessionChange() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => dismissSessionChange(),
		onSuccess: async () => {
			await queryClient.cancelQueries({ queryKey: SESSIONS_KEY });
			queryClient.setQueryData<SessionSettings>(
				SESSIONS_KEY,
				(settings) => settings && { ...settings, isChangeUnseen: false },
			);
		},
	});
}
