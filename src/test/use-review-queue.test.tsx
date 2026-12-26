// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { useReviewQueueCount } from "@/hooks/use-review-queue";
import { invalidateTradeQueries } from "@/lib/query-keys";

const state = vi.hoisted(() => ({
	accountId: 1,
	due: new Map<number, number>(),
	getReviewQueue: vi.fn(),
}));

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		activeAccount: { id: state.accountId },
		scopeId: state.accountId,
	}),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/server/reviewQueueActions", () => ({
	getReviewQueue: state.getReviewQueue,
	getReviewQueueCount: async ({ data }: { data: { portfolioId: number } }) =>
		state.due.get(data.portfolioId),
}));

beforeEach(() => {
	state.accountId = 1;
	state.due = new Map([
		[1, 3],
		[2, 8],
	]);
});

it("counts again after a trade change and after an account switch, and never reads the list", async () => {
	const client = new QueryClient({
		defaultOptions: { queries: { staleTime: 60_000 } },
	});
	const { result, rerender } = renderHook(() => useReviewQueueCount(), {
		wrapper: ({ children }: { children: ReactNode }) => (
			<QueryClientProvider client={client}>{children}</QueryClientProvider>
		),
	});
	await waitFor(() => expect(result.current.data).toBe(3));

	state.due.set(1, 2);
	await invalidateTradeQueries(client);
	await waitFor(() => expect(result.current.data).toBe(2));

	state.accountId = 2;
	rerender();
	expect(result.current.data).toBeUndefined();
	await waitFor(() => expect(result.current.data).toBe(8));
	expect(state.getReviewQueue).not.toHaveBeenCalled();
});
