// @vitest-environment jsdom
import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTradeList } from "@/hooks/use-trade-list";
import { type JournalSearch, journalSearchSchema } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";
import { SortDirection, TradeSortField } from "@/lib/trade-sort";
import { getTrades } from "@/server/getTrades";

const state = vi.hoisted(() => ({ scopeId: 1 }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		scopeId: state.scopeId,
		isError: false,
		isLoading: false,
		isFetching: false,
	}),
}));
vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({ timeZone: "UTC", dayEndsAt: 0 }),
}));
vi.mock("@/server/getTrades", () => ({ getTrades: vi.fn() }));

type Page = Awaited<ReturnType<typeof getTrades>>;
const pageOf = (page: number) => ({ page, total: 120 }) as Page;
let answer: (page: Page) => void;
let fail: (error: Error) => void;

const searchOf = (search: Partial<JournalSearch>) =>
	journalSearchSchema.parse({ period: PeriodPreset.All, ...search });

/** The list with page 1 of account 1, before the next answer arrives. */
async function openList() {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
	});
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	vi.mocked(getTrades).mockResolvedValueOnce(pageOf(1));
	const view = renderHook((search: JournalSearch) => useTradeList(search), {
		wrapper,
		initialProps: searchOf({}),
	});
	await waitFor(() => expect(view.result.current.data?.page).toBe(1));
	vi.mocked(getTrades).mockImplementation(
		() =>
			new Promise((resolve, reject) => {
				answer = resolve;
				fail = reject;
			}),
	);
	return view;
}

beforeEach(() => {
	state.scopeId = 1;
});
afterEach(() => {
	cleanup();
	onlineManager.setOnline(true);
	vi.clearAllMocks();
});

describe("the rows while another page loads", () => {
	it("keeps the rows of the page before, marked, until the answer", async () => {
		const { result, rerender } = await openList();
		rerender(searchOf({ page: 2 }));
		expect(result.current).toMatchObject({
			data: { page: 1 },
			isTurning: true,
			isLoading: false,
		});
		await act(async () => answer(pageOf(2)));
		await waitFor(() => expect(result.current.isTurning).toBe(false));
		expect(result.current.data?.page).toBe(2);
	});

	it("keeps the old order with the old rows while a new order loads", async () => {
		const { result, rerender } = await openList();
		const sort = TradeSortField.NetPnl;
		rerender(searchOf({ sort, dir: SortDirection.Desc }));
		expect(result.current.data?.sort.sort).toBe(TradeSortField.Day);
		await act(async () => answer(pageOf(1)));
		await waitFor(() => expect(result.current.data?.sort.sort).toBe(sort));
	});

	it.each([
		["filter", { symbol: "SPY" }],
		["filter and page", { symbol: "SPY", page: 2 }],
		["period", { period: PeriodPreset.Last7Days }],
	])("shows no old rows after a change of %s", async (_name, change) => {
		const { result, rerender } = await openList();
		rerender(searchOf(change));
		expect(result.current).toMatchObject({
			data: undefined,
			isTurning: false,
			isLoading: true,
		});
	});

	it("never shows rows of another account", async () => {
		const { result, rerender } = await openList();
		state.scopeId = 2;
		rerender(searchOf({ page: 2 }));
		expect(result.current.data).toBeUndefined();
		expect(result.current.isLoading).toBe(true);
	});

	it("says that it is offline and goes on when online", async () => {
		const { result, rerender } = await openList();
		act(() => onlineManager.setOnline(false));
		rerender(searchOf({ page: 2 }));
		expect(result.current).toMatchObject({ isTurning: true, isOffline: true });
		act(() => onlineManager.setOnline(true));
		await waitFor(() => expect(result.current.isOffline).toBe(false));
		await act(async () => answer(pageOf(2)));
		await waitFor(() => expect(result.current.data?.page).toBe(2));
	});

	it("shows the error of the page, and keeps it during a retry", async () => {
		const { result, rerender } = await openList();
		rerender(searchOf({ page: 2 }));
		await act(async () => fail(new Error("Connection lost")));
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(result.current.data).toBeUndefined();
		act(() => void result.current.retry());
		await waitFor(() => expect(result.current.isFetching).toBe(true));
		expect(result.current).toMatchObject({
			data: undefined,
			isError: true,
			isTurning: false,
		});
	});

	it("reads a page once when the pointer comes before the press", async () => {
		const { result, rerender } = await openList();
		act(() => result.current.prefetchPage(2));
		act(() => result.current.prefetchPage(2));
		await act(async () => answer(pageOf(2)));
		rerender(searchOf({ page: 2 }));
		expect(result.current).toMatchObject({
			data: { page: 2 },
			isTurning: false,
		});
		expect(getTrades).toHaveBeenCalledTimes(2);
	});
});
