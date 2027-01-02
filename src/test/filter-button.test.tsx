// @vitest-environment jsdom

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { JournalFilters } from "@/components/journal/FilterBar";
import { FilterButton } from "@/components/journal/filter-button";
import { FilterChips } from "@/components/journal/filter-chips";
import { SymbolMatch } from "@/lib/analysis-scope";
import { CLEARED_TRADE_FILTERS } from "@/lib/journal-search";
import { TagMatch } from "@/lib/trade-tag";

vi.mock("@tanstack/react-query", () => ({
	useQuery: () => ({ data: [{ id: 7, name: "Breakout" }] }),
}));
vi.mock("@/server/strategyActions", () => ({ getStrategies: vi.fn() }));
vi.mock("@/hooks/use-tags", () => ({
	useTags: () => ({
		data: [
			{ id: 3, name: "FOMO", color: "gray" },
			{ id: 4, name: "News", color: "blue" },
		],
	}),
	useCreateTag: () => ({ mutate: vi.fn() }),
	isPendingTag: () => false,
}));
vi.mock("@/hooks/use-trade-counts", () => ({ useTradeCounts: vi.fn() }));
vi.mock("@/hooks/use-saved-views", () => ({
	useAppliedView: () => ({ view: undefined, isModified: false }),
}));
vi.mock("@/hooks/use-trading-sessions", () => ({
	useTradingSessions: () => ({ data: undefined }),
}));
vi.mock("@/components/journal/saved-views-menu", () => ({
	SavedViewsMenu: () => <button type="button">Views</button>,
}));
const isMobile = vi.hoisted(() => ({ current: false }));
vi.mock("@/hooks/use-mobile", () => ({
	useIsMobile: () => isMobile.current,
}));
vi.stubGlobal(
	"ResizeObserver",
	class {
		observe() {}
		unobserve() {}
		disconnect() {}
	},
);

function renderPageBar(filters: JournalFilters = {}) {
	const onFiltersChange = vi.fn();
	render(
		<header>
			<FilterChips filters={filters} onFiltersChange={onFiltersChange} hasAll />
			<FilterButton filters={filters} onFiltersChange={onFiltersChange} />
		</header>,
	);
	return onFiltersChange;
}

const openFilters = () =>
	fireEvent.click(screen.getByRole("button", { name: "Filter" }));

afterEach(() => {
	isMobile.current = false;
	vi.useRealTimers();
});

describe("FilterButton", () => {
	it("keeps the filters and the saved views behind one button", () => {
		renderPageBar();
		expect(screen.getAllByRole("button")).toHaveLength(1);
		openFilters();
		const filters = screen.getByRole("dialog", { name: "Filters" });
		for (const name of ["Strategy", "Side", "Status", "Tags", "Views"])
			expect(filters.textContent).toContain(name);
		expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
	});

	it("starts in the search, but not on a phone, where that opens the keyboard", () => {
		renderPageBar();
		openFilters();
		expect(document.activeElement).toBe(screen.getByLabelText("Symbol"));
		cleanup();

		isMobile.current = true;
		renderPageBar();
		openFilters();
		expect(document.activeElement).toBe(screen.getByRole("dialog"));
	});

	it("keeps a symbol that the trader typed just before the filters closed", () => {
		vi.useFakeTimers();
		const onFiltersChange = renderPageBar({ side: "LONG" });
		openFilters();
		fireEvent.change(screen.getByRole("textbox", { name: "Symbol" }), {
			target: { value: "SPY" },
		});
		openFilters();
		act(() => vi.advanceTimersByTime(400));
		expect(onFiltersChange).toHaveBeenLastCalledWith({
			side: "LONG",
			symbol: "SPY",
			symbolMatch: undefined,
		});
	});

	it("clears the trade filters and keeps the days", () => {
		const onFiltersChange = renderPageBar({
			side: "LONG",
			dateFrom: "2026-02-01",
		});
		openFilters();
		fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
		expect(onFiltersChange).toHaveBeenLastCalledWith({
			dateFrom: "2026-02-01",
			...CLEARED_TRADE_FILTERS,
		});
	});
});

describe("FilterChips with every filter", () => {
	it.each<[JournalFilters, string, string]>([
		[{ symbol: "SPY" }, "Symbol: SPY", "Clear symbol filter"],
		[{ setupId: "7" }, "Strategy: Breakout", "Clear strategy filter"],
		[{ setupId: "none" }, "No strategy", "Clear strategy filter"],
		[{ side: "LONG" }, "Side: Long", "Clear side filter"],
		[{ status: "CLOSED" }, "Status: Closed", "Clear status filter"],
		[{ mistake: "FOMO" }, "Mistake: FOMO", "Clear mistake filter"],
		[
			{ confidence: "HIGH,LOW" },
			"Confidence: High, Low",
			"Clear confidence filter",
		],
		[{ tags: "3,4" }, "Tags: FOMO, News", "Clear tag filter"],
		[
			{ tags: "3,4", tagMatch: TagMatch.All },
			"Tags: FOMO and News",
			"Clear tag filter",
		],
	])("shows %o, and clears it", (filters, text, clearLabel) => {
		const onFiltersChange = renderPageBar(filters);
		const bar = screen.getByRole("banner");
		expect(bar.textContent).toContain(text);
		fireEvent.click(screen.getByRole("button", { name: clearLabel }));
		const [cleared] = onFiltersChange.mock.lastCall ?? [];
		expect(Object.values(cleared).filter(Boolean)).toEqual([]);
	});

	it("says an exact symbol once", () => {
		renderPageBar({ symbol: "SPY", symbolMatch: SymbolMatch.Exact });
		expect(screen.getByRole("banner").textContent).toBe("Symbol is SPYFilter");
	});
});
