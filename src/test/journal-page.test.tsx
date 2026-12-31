// @vitest-environment jsdom

import { act, fireEvent, render } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PeriodChange } from "@/components/period/period-strip";
import { useAccountStore } from "@/lib/account-store";
import { type JournalSearch, journalSearchSchema } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";

const mocks = vi.hoisted(() => ({
	navigate: vi.fn(),
	retry: vi.fn(),
	search: {} as JournalSearch,
	hasPanel: false,
	hasTrades: true,
	list: {} as Record<string, unknown>,
}));

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ accounts: [], activeAccount: { id: 1 }, scopeId: 1 }),
}));
vi.mock("@/components/sample/sample-notice", () => ({
	NoImportInSample: Empty,
}));
vi.mock("@/hooks/use-day-clock", () => ({
	useClockOf: () => () => ({ timeZone: "UTC", dayEndsAt: 0 }),
	useDayClock: () => ({
		timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		dayEndsAt: 0,
	}),
}));
vi.mock("@tanstack/react-router", () => ({
	createFileRoute: () => (options: object) => ({ options }),
	redirect: vi.fn(),
	retainSearchParams: () => vi.fn(),
	useNavigate: () => mocks.navigate,
	useSearch: () => mocks.search,
	// The menu moves the focus to its items, so it needs the ref.
	Link: ({ children, ref }: ComponentProps<"a">) => (
		<a href="/" ref={ref}>
			{children}
		</a>
	),
	Navigate: (props: object) => {
		mocks.navigate(props);
		return null;
	},
}));

const DATA = {
	trades: [{ id: 5 }],
	total: 60,
	closedSummary: { count: 40, netPnl: 12.5 },
	page: 1,
	pageSize: 50,
	sort: { sort: "day", dir: "desc" },
};
vi.mock("@/hooks/use-trade-list", () => ({
	useTradeList: () => ({
		data: DATA,
		filter: { portfolioId: 1 },
		isError: false,
		isTurning: false,
		isLoading: false,
		isFetching: false,
		retry: mocks.retry,
		...mocks.list,
	}),
}));

vi.mock("@/components/journal/FilterBar", () => ({
	FilterBar: ({
		onFiltersChange,
		children,
	}: {
		onFiltersChange: (filters: object) => void;
		children: ReactNode;
	}) => (
		<>
			<button type="button" onClick={() => onFiltersChange({ symbol: "SPY" })}>
				Filter SPY
			</button>
			{children}
		</>
	),
}));

const Empty = () => null;
vi.mock("@/components/period/period-strip", () => ({
	PeriodStrip: ({ onChange }: { onChange: PeriodChange }) => (
		<button
			type="button"
			onClick={() =>
				onChange(
					{ preset: PeriodPreset.Custom, from: "2026-02-01", to: "2026-02-03" },
					{ replace: true },
				)
			}
		>
			Choose days
		</button>
	),
}));
vi.mock("@/components/broker/broker-sync-notice", () => ({
	BrokerSyncNotice: Empty,
}));
vi.mock("@/components/journal/bulk-edit-bar", () => ({ BulkEditBar: Empty }));
vi.mock("@/components/journal/group-positions-dialog", () => ({
	GroupSuggestionsNotice: Empty,
}));
vi.mock("@/components/journal/import-button", () => ({ ImportButton: Empty }));
vi.mock("@/components/journal/export-dialog", () => ({ ExportDialog: Empty }));
vi.mock("@/components/journal/filter-chips", () => ({ FilterChips: Empty }));
vi.mock("@/components/journal/JournalTable", () => ({
	JournalTable: () => <p>Rows</p>,
	JournalTableSkeleton: () => <p>Loading</p>,
}));
vi.mock("@/components/journal/trade-panel", () => ({
	TradePanel: ({
		tradeId,
		onOpen,
		onClose,
	}: {
		tradeId: number;
		onOpen: (id: number, position: number) => void;
		onClose: () => void;
	}) => (
		<aside aria-label="Trade">
			{tradeId}
			<button type="button" onClick={() => onOpen(9, 51)}>
				Next
			</button>
			<button type="button" onClick={onClose}>
				Close
			</button>
		</aside>
	),
}));
vi.mock("@/hooks/use-has-side-panel", () => ({
	useHasSidePanel: () => mocks.hasPanel,
}));
vi.mock("@/hooks/use-review-link", () => ({ useReviewLink: () => undefined }));
vi.mock("@/components/app-page-header", () => ({
	AppPageHeader: Empty,
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-onboarding", () => ({
	useOnboarding: () => ({ hasTrades: mocks.hasTrades }),
}));
vi.mock("@/hooks/use-trade-selection", () => ({
	useTradeSelection: () => ({ selectedIds: new Set(), isSelecting: false }),
}));

class ResizeObserverStub {
	observe() {}
	unobserve() {}
	disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

const { Route } = await import("@/routes/_authenticated/trades");
const JournalPage = (
	Route as unknown as { options: { component: () => ReactNode } }
).options.component;

function renderJournal(search: Record<string, unknown> = {}) {
	mocks.search = journalSearchSchema.parse(search);
	return render(<JournalPage />);
}

afterEach(() => {
	vi.clearAllMocks();
	mocks.list = {};
	mocks.hasPanel = false;
	mocks.hasTrades = true;
});

describe("journal page", () => {
	it("shows the count and the result of the whole list", () => {
		const view = renderJournal();
		expect(view.getByText("60 trades, 40 closed")).toBeTruthy();
		expect(view.getByText("+$12.50")).toBeTruthy();
		expect(view.getByText("Page 1 of 2")).toBeTruthy();
	});

	it("goes to page 1 when a filter changes", () => {
		const view = renderJournal({ page: 2 });
		fireEvent.click(view.getByRole("button", { name: "Filter SPY" }));
		expect(mocks.navigate).toHaveBeenCalledWith({
			search: expect.objectContaining({ symbol: "SPY", page: 1 }),
		});
	});

	it("puts the chosen days in the address and goes to page 1", () => {
		const view = renderJournal({ page: 2, symbol: "SPY" });
		fireEvent.click(view.getByRole("button", { name: "Choose days" }));

		const [{ search, replace }] = mocks.navigate.mock.calls.at(-1) ?? [];
		expect(replace).toBe(true);
		expect(search({ page: 2, symbol: "SPY" })).toEqual({
			page: 1,
			symbol: "SPY",
			period: PeriodPreset.Custom,
			dateFrom: "2026-02-01",
			dateTo: "2026-02-03",
		});
	});

	const none = { data: { ...DATA, trades: [], total: 0 } };

	it("offers all time when the period is empty", () => {
		mocks.list = none;
		const view = renderJournal();
		expect(view.getByText("No trades in this period")).toBeTruthy();
		fireEvent.click(view.getByRole("button", { name: "Show all time" }));
		expect(mocks.navigate).toHaveBeenLastCalledWith({
			search: expect.objectContaining({ period: PeriodPreset.All, page: 1 }),
		});
	});

	it("offers to clear the filters when they match nothing", () => {
		mocks.list = { ...none, filter: { portfolioId: 1, symbol: "SPY" } };
		const view = renderJournal({ symbol: "SPY", period: PeriodPreset.All });
		expect(view.queryByRole("button", { name: "Show all time" })).toBeNull();
		fireEvent.click(view.getByRole("button", { name: "Clear filters" }));
		expect(mocks.navigate).toHaveBeenLastCalledWith({
			search: expect.objectContaining({ symbol: undefined, page: 1 }),
		});
	});

	it("offers a broker when there is no trade yet", () => {
		mocks.list = none;
		mocks.hasTrades = false;
		const view = renderJournal();
		expect(view.getByText("No trades yet")).toBeTruthy();
		expect(view.getByRole("link", { name: "Connect a broker" })).toBeTruthy();
	});

	it("says that the trades did not load, and never that there are none", () => {
		mocks.list = { data: undefined, isError: true };
		const view = renderJournal({ page: 2, symbol: "SPY" });
		expect(view.getByRole("alert").textContent).toContain(
			"Your trades did not load",
		);
		expect(view.queryByText(/No trades|0 trades/)).toBeNull();
		fireEvent.click(view.getByRole("button", { name: "Retry" }));
		expect(mocks.retry).toHaveBeenCalledOnce();
		expect(mocks.navigate).not.toHaveBeenCalled();
	});

	it("keeps the list and says that it can be old when a refresh fails", () => {
		mocks.list = { isError: true };
		const view = renderJournal();
		expect(view.getByText("Rows")).toBeTruthy();
		expect(view.getByRole("alert").textContent).toContain("out of date");
	});

	it("shows a loading list", () => {
		mocks.list = { data: undefined, isLoading: true };
		expect(renderJournal().getByText("Loading")).toBeTruthy();
	});

	it("keeps the open trade in the address, with the page that holds it", () => {
		mocks.hasPanel = true;
		const view = renderJournal({ trade: 5 });
		expect(view.getByRole("complementary").textContent).toContain("5");
		fireEvent.click(view.getByRole("button", { name: "Next" }));
		const [{ search, replace }] = mocks.navigate.mock.calls.at(-1) ?? [];
		expect(replace).toBe(true);
		expect(search({ trade: 5, page: 1, symbol: "SPY" })).toEqual({
			trade: 9,
			page: 2,
			symbol: "SPY",
		});
		fireEvent.click(view.getByRole("button", { name: "Close" }));
		expect(
			mocks.navigate.mock.calls.at(-1)?.[0].search({ trade: 5, page: 1 }),
		).toEqual({ trade: undefined, page: 1 });
	});

	it("has no panel where the window is narrow", () => {
		expect(renderJournal({ trade: 5 }).queryByRole("complementary")).toBeNull();
	});

	it("goes to page 1 when the account changes", () => {
		renderJournal({ page: 2 });
		act(() => useAccountStore.getState().setActiveAccount("user-1", 2));

		const [{ search, replace }] = mocks.navigate.mock.calls.at(-1) ?? [];
		expect(replace).toBe(true);
		expect(search({ page: 2, symbol: "SPY", trade: 5 })).toEqual({
			page: 1,
			symbol: "SPY",
			trade: undefined,
		});
	});

	it("replaces a page above the last page with the last page", () => {
		renderJournal({ page: 99, symbol: "SPY" });
		expect(mocks.navigate).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "/trades",
				search: expect.objectContaining({ page: 2, symbol: "SPY" }),
				replace: true,
			}),
		);
	});

	it("keeps the rows of the old page, marked as busy, while a page loads", () => {
		mocks.list = { isTurning: true, data: { ...DATA, total: 200 } };
		const view = renderJournal({ page: 2 });
		const isBusy = () =>
			view.getByText("Rows").parentElement?.getAttribute("aria-busy");
		expect(isBusy()).toBe("true");
		expect(view.getByText("Page 1 of 4")).toBeTruthy();
		expect(view.queryByText(/You are offline/)).toBeNull();
		fireEvent.click(view.getByRole("button", { name: "Next page" }));
		expect(mocks.navigate).toHaveBeenLastCalledWith({
			search: expect.objectContaining({ page: 3 }),
		});
		mocks.list = {};
		view.rerender(<JournalPage />);
		expect(isBusy()).toBe("false");
	});

	it("marks the order of the shown rows in the menu while another order loads", () => {
		mocks.list = { isTurning: true };
		const view = renderJournal({ sort: "symbol", dir: "asc" });
		const checked = () => {
			fireEvent.keyDown(
				view.getByRole("button", { name: "Columns, order and export" }),
				{ key: "Enter" },
			);
			const items = view
				.getAllByRole("menuitemradio", { checked: true })
				.map(({ textContent }) => textContent);
			fireEvent.keyDown(view.getByRole("menu"), { key: "Escape" });
			return items;
		};
		expect(checked()).toEqual(["Day", "Newest first"]);
		mocks.list = { data: { ...DATA, sort: { sort: "symbol", dir: "asc" } } };
		view.rerender(<JournalPage />);
		expect(checked()).toEqual(["Symbol", "A to Z"]);
	});

	it("says why a page does not load when the trader is offline", () => {
		mocks.list = { isTurning: true, isOffline: true };
		const view = renderJournal({ page: 2 });
		expect(view.getByText("Rows")).toBeTruthy();
		expect(view.getByRole("status").textContent).toContain("You are offline");
	});

	it("keeps a page that exists", () => {
		renderJournal({ page: 2 });
		expect(mocks.navigate).not.toHaveBeenCalled();
	});
});
