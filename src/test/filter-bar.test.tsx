// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilterBar, type JournalFilters } from "@/components/journal/FilterBar";
import { FilterChips } from "@/components/journal/filter-chips";
import { SymbolMatch } from "@/lib/analysis-scope";
import { CLEARED_TRADE_FILTERS } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";
import { PlanAdherence } from "@/lib/playbook-check";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";

vi.mock("@tanstack/react-query", () => ({
	useQuery: () => ({ data: [{ id: 7, name: "Breakout" }] }),
}));

vi.mock("@/server/strategyActions", () => ({
	getStrategies: vi.fn(),
}));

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

const countedScopes = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-trade-counts", () => ({
	useTradeCounts: (scopes: unknown[], isEnabled: boolean) => {
		countedScopes(scopes);
		return isEnabled ? scopes.map((_, index) => index + 10) : undefined;
	},
}));

vi.mock("@/components/journal/saved-views-menu", () => ({
	SavedViewsMenu: () => null,
}));

const appliedView = vi.hoisted(() => ({
	current: {
		view: undefined as { name: string } | undefined,
		isModified: false,
	},
}));

vi.mock("@/hooks/use-saved-views", () => ({
	useAppliedView: () => appliedView.current,
}));

function renderFilterBar(filters: JournalFilters = {}, hasCounts = false) {
	const onFiltersChange = vi.fn();
	const view = render(
		<>
			<header>
				<FilterChips filters={filters} onFiltersChange={onFiltersChange} />
			</header>
			<FilterBar
				filters={filters}
				onFiltersChange={onFiltersChange}
				hasCounts={hasCounts}
			/>
		</>,
	);
	return { ...view, onFiltersChange };
}

afterEach(() => {
	appliedView.current = { view: undefined, isModified: false };
	vi.clearAllMocks();
	vi.useRealTimers();
});

const filterButton = () => screen.getByRole("button", { name: /^Filter/ });
const openMenu = (name: string) =>
	fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });
function choose(menu: string, option: string) {
	openMenu(menu);
	fireEvent.click(screen.getByRole("menuitemcheckbox", { name: option }));
}

describe("FilterBar", () => {
	it("opens the filters in a second row, with the value of each active one", () => {
		renderFilterBar({ side: "LONG" });
		expect(filterButton().getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByRole("button", { name: "Strategy" })).toBeNull();
		fireEvent.click(filterButton());
		expect(filterButton().getAttribute("aria-expanded")).toBe("true");
		for (const name of [
			"Strategy",
			"Side: Long",
			"Status",
			"Mistake",
			"Confidence",
			"Tags",
		])
			expect(screen.getByRole("button", { name })).toBeTruthy();
	});

	it("replaces a single value, and adds to a list of values", () => {
		const { onFiltersChange } = renderFilterBar({
			side: "LONG",
			mistake: "FOMO",
		});
		fireEvent.click(filterButton());
		choose("Side: Long", "Short");
		expect(onFiltersChange).toHaveBeenLastCalledWith({
			side: "SHORT",
			mistake: "FOMO",
		});
		choose("Mistake: FOMO", "Oversized");
		expect(onFiltersChange).toHaveBeenLastCalledWith({
			side: "LONG",
			mistake: "FOMO,Oversize Position",
		});
	});

	it("shows how many trades each option would leave, on top of the other filters", () => {
		renderFilterBar({ side: "LONG", symbol: "SPY" }, true);
		fireEvent.click(filterButton());
		openMenu("Strategy");
		expect(
			screen
				.getAllByRole("menuitemcheckbox")
				.map((option) => option.textContent),
		).toEqual(["Breakout10, 10 trades", "No strategy11, 11 trades"]);
		expect(countedScopes.mock.lastCall?.[0][3]).toMatchObject({
			search: { symbol: "SPY", side: "SHORT" },
		});
	});

	it("keeps the period when the user clears all filters", () => {
		const { onFiltersChange } = renderFilterBar({
			symbol: "AAPL",
			status: "OPEN",
			period: PeriodPreset.ThisMonth,
		});

		expect(screen.getByText("2")).toBeTruthy();
		fireEvent.click(filterButton());
		fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
		expect(onFiltersChange).toHaveBeenLastCalledWith({
			...CLEARED_TRADE_FILTERS,
			period: PeriodPreset.ThisMonth,
		});
	});

	it("debounces symbol changes", () => {
		vi.useFakeTimers();
		const { onFiltersChange } = renderFilterBar();

		fireEvent.change(screen.getByRole("textbox", { name: "Symbol" }), {
			target: { value: "NVDA" },
		});
		expect(onFiltersChange).not.toHaveBeenCalled();

		act(() => vi.advanceTimersByTime(300));
		expect(onFiltersChange).toHaveBeenCalledWith({ symbol: "NVDA" });
	});

	it("drops a pending symbol when the user clears all filters", () => {
		vi.useFakeTimers();
		const { onFiltersChange } = renderFilterBar({ side: "LONG" });
		fireEvent.click(filterButton());
		const input = screen.getByRole("textbox", { name: "Symbol" });

		fireEvent.change(input, { target: { value: "NVDA" } });
		fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
		act(() => vi.advanceTimersByTime(300));

		expect((input as HTMLInputElement).value).toBe("");
		expect(onFiltersChange).toHaveBeenCalledTimes(1);
		expect(onFiltersChange).toHaveBeenCalledWith({
			...CLEARED_TRADE_FILTERS,
			side: undefined,
		});
	});

	it("shows the tag filter with its match mode and switches to every tag", () => {
		const { onFiltersChange } = renderFilterBar({ tags: "3,4" });

		expect(screen.getByText("Tags, any of: FOMO, News")).toBeTruthy();
		fireEvent.click(filterButton());
		expect(screen.getByRole("button", { name: "Tags: 2" })).toBeTruthy();
		fireEvent.click(screen.getByRole("radio", { name: "All of them" }));
		expect(onFiltersChange).toHaveBeenCalledWith({
			tags: "3,4",
			tagMatch: "all",
		});
		fireEvent.click(screen.getByRole("button", { name: "Clear tag filter" }));
		expect(onFiltersChange).toHaveBeenLastCalledWith({
			tags: undefined,
			tagMatch: undefined,
		});
	});

	it("shows a chip for every active filter", () => {
		renderFilterBar({
			period: PeriodPreset.ThisMonth,
			symbol: "SPY",
			side: "LONG",
			status: "CLOSED",
			setupId: "7",
			confidence: "HIGH,LOW",
			mistake: "FOMO",
			tags: "3",
		});

		for (const chip of [
			"Symbol: SPY",
			"Long",
			"Closed",
			"Strategy: Breakout",
			"Confidence: High, Low",
			"Mistake: FOMO",
			"Tags, any of: FOMO",
		])
			expect(screen.getByText(chip)).toBeTruthy();
		for (const field of ["strategy", "confidence", "mistake"])
			expect(
				screen.getByRole("button", { name: `Clear ${field} filter` }),
			).toBeTruthy();
	});

	it("leaves the period to the strip and names a missing strategy", () => {
		renderFilterBar({ period: PeriodPreset.ThisMonth, setupId: "none" });

		expect(screen.queryByText(/This month/)).toBeNull();
		expect(screen.getByText("Strategy: None")).toBeTruthy();
	});

	it("shows and clears the plan adherence filter of a strategy link", () => {
		const { onFiltersChange } = renderFilterBar({
			setupId: "7",
			adherence: PlanAdherence.Unchecked,
		});

		expect(screen.getByText("Plan: Not checked")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Clear plan filter" }));
		expect(onFiltersChange).toHaveBeenCalledWith(
			expect.objectContaining({ setupId: "7", adherence: undefined }),
		);
	});

	it("shows and clears the rule check filter of a chart link", () => {
		const { onFiltersChange } = renderFilterBar({
			ruleCheck: RuleOutcome.NotSet,
		});

		expect(screen.getByText("Rules: Not checked")).toBeTruthy();
		fireEvent.click(
			screen.getByRole("button", { name: "Clear rule check filter" }),
		);
		expect(onFiltersChange).toHaveBeenCalledWith(
			expect.objectContaining({ ruleCheck: undefined }),
		);
	});

	it("shows and clears the Sunday and midnight filters of a chart link", () => {
		const { onFiltersChange } = renderFilterBar({ weekday: 0, entryHour: 0 });

		expect(screen.getByText("Day: Sunday")).toBeTruthy();
		expect(screen.getByText("Entry hour: 00:00")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Clear day filter" }));
		expect(onFiltersChange).toHaveBeenCalledWith(
			expect.objectContaining({ weekday: undefined, entryHour: 0 }),
		);
	});

	it("shows an exact symbol from a chart and drops the exact match when the user types", () => {
		vi.useFakeTimers();
		const { onFiltersChange } = renderFilterBar({
			symbol: "EURUSD",
			symbolMatch: SymbolMatch.Exact,
		});
		expect(screen.getByText("Symbol is EURUSD")).toBeTruthy();

		fireEvent.click(filterButton());
		fireEvent.change(screen.getByRole("textbox", { name: "Symbol" }), {
			target: { value: "EUR" },
		});
		act(() => vi.advanceTimersByTime(300));
		expect(onFiltersChange).toHaveBeenLastCalledWith(
			expect.objectContaining({ symbol: "EUR", symbolMatch: undefined }),
		);
	});

	it("clears the symbol input when the URL symbol is cleared", () => {
		vi.useFakeTimers();
		const { onFiltersChange, rerender } = renderFilterBar({ symbol: "SPY" });
		fireEvent.click(filterButton());

		rerender(
			<>
				<header />
				<FilterBar filters={{}} onFiltersChange={onFiltersChange} />
			</>,
		);
		act(() => vi.advanceTimersByTime(300));

		expect(
			(screen.getByRole("textbox", { name: "Symbol" }) as HTMLInputElement)
				.value,
		).toBe("");
		expect(onFiltersChange).not.toHaveBeenCalled();
	});

	it("shows the applied view, marks a changed scope and closes the view only", () => {
		appliedView.current = { view: { name: "Feb SPY" }, isModified: true };
		const { onFiltersChange } = renderFilterBar({
			symbol: "SPY",
			savedView: 2,
		});

		expect(screen.getByText("View: Feb SPY")).toBeTruthy();
		expect(screen.getByText(", changed")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Close saved view" }));
		expect(onFiltersChange).toHaveBeenCalledWith({
			symbol: "SPY",
			savedView: undefined,
		});
	});

	it("shows no chip row for a saved view id that does not resolve", () => {
		renderFilterBar({ savedView: 99 });

		expect(screen.getByRole("banner").textContent).toBe("");
	});
});
