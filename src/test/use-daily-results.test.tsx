// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { useDailyResults } from "@/hooks/use-daily-results";
import { journalSearchSchema } from "@/lib/journal-search";
import { UTC_DAY } from "@/lib/trading-day";

const getDailyResults = vi.hoisted(() =>
	vi.fn(async (_input: { data: unknown }) => ({ days: {}, hasTrades: true })),
);
vi.mock("@/server/calendarActions", () => ({ getDailyResults }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ activeAccount: { id: 7 } }),
}));

const REQUEST = { from: "2026-06-28", to: "2026-12-24" };

it("reads the days again for a filter, not for a period, a page or an order", async () => {
	const client = new QueryClient();
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	const { result, rerender } = renderHook(
		(search: Record<string, unknown>) =>
			useDailyResults(journalSearchSchema.parse(search), REQUEST, UTC_DAY),
		{ wrapper, initialProps: {} },
	);
	await waitFor(() => expect(result.current.hasTrades).toBe(true));

	rerender({ page: 3, sort: "netPnl", dir: "asc", period: "7d" });
	expect(result.current.hasTrades).toBe(true);
	expect(getDailyResults).toHaveBeenCalledTimes(1);

	rerender({ symbol: "AAPL" });
	await waitFor(() => expect(getDailyResults).toHaveBeenCalledTimes(2));
	expect(getDailyResults.mock.lastCall?.[0].data).toMatchObject({
		portfolioId: 7,
		symbol: "AAPL",
		from: "2026-06-28T00:00:00.000Z",
		to: "2026-12-25T00:00:00.000Z",
	});
});
