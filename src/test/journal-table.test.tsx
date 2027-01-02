// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	JournalTable,
	type JournalTableProps,
} from "@/components/journal/JournalTable";
import { RiskRuleKind, RuleOutcome } from "@/lib/risk-rule-evaluation";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import { useTradeColumnsStore } from "@/lib/trade-columns-store";
import { SortDirection, TradeSortField } from "@/lib/trade-sort";
import { UTC_DAY } from "@/lib/trading-day";

const followed = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ accounts: [] }),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({
		children,
		to,
		params: _params,
		search,
		onClick,
		...props
	}: ComponentProps<"a"> & {
		children: ReactNode;
		to: string;
		params?: object;
		search?: unknown;
	}) => (
		<a
			{...props}
			href={typeof search === "object" ? `${to}?${JSON.stringify(search)}` : to}
			onClick={(event: MouseEvent<HTMLAnchorElement>) => {
				onClick?.(event);
				if (!event.defaultPrevented) followed();
				event.preventDefault();
			}}
		>
			{children}
		</a>
	),
}));

const trade = (id: number, values: Partial<Trade> = {}): Trade => ({
	id,
	symbol: `SYM${id}`,
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date("2026-10-01T10:00:00Z"),
	exitDate: new Date("2026-10-01T12:30:00Z"),
	entryPrice: "1.10",
	exitPrice: "1.20",
	quantity: "1",
	netPnl: "12.50",
	returnPercent: "9.09",
	...values,
});

const DAY = { count: 2, netPnl: 25, earlierPnl: null, isReviewed: false };
const byDay = { sort: TradeSortField.Day, dir: SortDirection.Desc };

function show(
	props: Partial<Omit<JournalTableProps, "selection">> & {
		selection?: Partial<JournalTableProps["selection"]>;
	} = {},
) {
	const selection = {
		selectedIds: new Set<number>(),
		isSelecting: false,
		isRowToggle: false,
		...props.selection,
		onToggle: vi.fn(),
		onTogglePage: vi.fn(),
	};
	const onSortChange = vi.fn();
	const onPeek = vi.fn();
	const all: JournalTableProps = {
		trades: [trade(1), trade(2)],
		summary: {
			days: { "2026-10-01": DAY },
			open: { count: 0, earlier: 0 },
			pending: { count: 0, earlier: 0 },
		},
		currency: "USD",
		clockOf: () => UTC_DAY,
		sort: byDay,
		onSortChange,
		onPeek,
		...props,
		selection,
	};
	return {
		...render(<JournalTable {...all} />),
		selection,
		onSortChange,
		onPeek,
	};
}

const rowOf = (name: string) =>
	screen.getByRole("link", { name }).closest("tr") as HTMLElement;
const headings = () =>
	screen.getAllByRole("rowheader").map((heading) => heading.textContent);
const linkOf = (id: number) =>
	screen.getByRole("link", { name: `SYM${id} Long` });

afterEach(() => {
	vi.clearAllMocks();
	useTradeColumnsStore.setState({ hasMoreColumns: false });
});

describe("the columns", () => {
	const headers = () =>
		screen.getAllByRole("columnheader").map((header) => header.textContent);

	it("starts with seven, and puts the others after the result", () => {
		show().unmount();
		useTradeColumnsStore.setState({ hasMoreColumns: true });
		show();
		expect(headers().slice(1)).toEqual([
			"Time",
			"Symbol",
			"Strategy",
			"Your note",
			"Reviewed",
			"R",
			"Result",
			"Size",
			"Entry",
			"Exit",
			"Held",
			"Fees",
			"Price return",
			"Tags",
		]);
	});

	it("rounds a price and keeps the digits of a very small one", () => {
		useTradeColumnsStore.setState({ hasMoreColumns: true });
		show({
			trades: [
				trade(1, {
					symbol: "EURUSD",
					entryPrice: "1.09750",
					exitPrice: "0.0000000000002",
				}),
			],
		});
		const row = within(rowOf("EURUSD Long"));
		expect(row.getByText("1.09750 USD")).toBeTruthy();
		expect(row.getByText("0.0000000000002 USD")).toBeTruthy();
	});

	it("draws R from one zero line, and colours a result only without a bar", () => {
		const initialRiskSnapshot = {
			accountCurrency: "USD",
		} as Trade["initialRiskSnapshot"];
		const plan = { initialRiskAmount: "100", initialRiskSnapshot };
		show({
			trades: [
				trade(1, { netPnl: "200", ...plan }),
				trade(2, { netPnl: "-100", ...plan }),
				trade(3, { netPnl: "50" }),
			],
		});
		const bar = (name: string, tone: string) => {
			const style = rowOf(name).querySelector<HTMLElement>(tone)?.style;
			return style && [style.left, style.width].map(Number.parseFloat);
		};
		const [zero, won] = bar("SYM1 Long", ".bg-success") ?? [];
		const [start, lost] = bar("SYM2 Long", ".bg-destructive") ?? [];
		expect(start + lost).toBeCloseTo(zero);
		expect(won).toBeCloseTo(2 * lost);
		expect(bar("SYM3 Long", ".bg-success")).toBeUndefined();
		expect(screen.getByText("+$200.00").className).not.toContain("success");
		expect(screen.getByText("+$50.00").className).toContain("success");
	});

	it("marks the sorted column and sorts another one", () => {
		const { onSortChange } = show({
			sort: { sort: TradeSortField.NetPnl, dir: SortDirection.Desc },
		});
		const result = screen.getByRole("columnheader", { name: /Result/ });
		expect(result.getAttribute("aria-sort")).toBe("descending");
		fireEvent.click(screen.getByRole("button", { name: "Sort by symbol" }));
		expect(onSortChange).toHaveBeenCalledWith(TradeSortField.Symbol);
	});
});

describe("the days", () => {
	// A heading shows the year only when it is not this year.
	beforeEach(() => {
		vi.useFakeTimers({
			now: new Date("2026-10-02T12:00:00Z"),
			toFake: ["Date"],
		});
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("puts open and pending trades first, each under its own heading", () => {
		show({
			trades: [
				trade(1, {
					status: TradeStatus.Open,
					netPnl: null,
					floatingResult: "117.60",
				}),
				trade(2, { status: TradeStatus.Pending, netPnl: null }),
				trade(3),
				trade(4, { exitDate: new Date("2026-09-30T23:59:00Z") }),
			],
			summary: {
				days: {
					"2026-10-01": { ...DAY, count: 1, netPnl: 12.5 },
					"2026-09-30": { ...DAY, count: 1, netPnl: 12.5 },
				},
				open: { count: 1, earlier: 1 },
				pending: { count: 1, earlier: 0 },
			},
		});
		expect(headings()).toEqual([
			"Open1 opened before these days",
			"Pending",
			"Thu Oct 1",
			"Wed Sep 30",
		]);
		expect(screen.getAllByText("+$117.60")).toHaveLength(2);
	});

	it("shows the total of the server, and says when the day goes on on another page", () => {
		show({
			summary: {
				days: { "2026-10-01": { ...DAY, count: 8, netPnl: -40 } },
				open: { count: 0, earlier: 0 },
				pending: { count: 0, earlier: 0 },
			},
		});
		expect(headings()).toEqual(["Thu Oct 12 of 8 trades on this page"]);
		expect(screen.getByText("-$40.00")).toBeTruthy();
	});

	it("says how much of a day closed earlier, where Calendar counts it", () => {
		show({
			summary: {
				days: { "2026-10-01": { ...DAY, earlierPnl: 10 } },
				open: { count: 0, earlier: 0 },
				pending: { count: 0, earlier: 0 },
			},
		});
		expect(screen.getByText("+$10.00 of it came on earlier days")).toBeTruthy();
	});

	it("links to the review of a past day until that review is complete", () => {
		const review = { portfolioId: 7, isPastDay: () => true };
		const link = () => screen.queryByRole("link", { name: "Write review" });
		const view = show({ review });
		expect(link()?.getAttribute("href")).toBe(
			'/reviews?{"kind":"DAILY","day":"2026-10-01","account":7}',
		);
		view.unmount();
		show({ review: { ...review, isPastDay: () => false } }).unmount();
		expect(link()).toBeNull();
		show({
			review,
			summary: {
				days: { "2026-10-01": { ...DAY, isReviewed: true } },
				open: { count: 0, earlier: 0 },
				pending: { count: 0, earlier: 0 },
			},
		});
		expect(link()).toBeNull();
	});

	it("offers the review of the newest day only", () => {
		show({
			trades: [
				trade(1),
				trade(2, { exitDate: new Date("2026-09-30T12:00:00Z") }),
			],
			summary: {
				days: { "2026-10-01": DAY, "2026-09-30": DAY },
				open: { count: 0, earlier: 0 },
				pending: { count: 0, earlier: 0 },
			},
			review: { portfolioId: 7, isPastDay: () => true },
		});
		const links = screen.getAllByRole("link", { name: "Write review" });
		expect(links).toHaveLength(1);
		expect(links[0].getAttribute("href")).toContain("2026-10-01");
	});

	it("go away in another order", () => {
		show({ sort: { sort: TradeSortField.NetPnl, dir: SortDirection.Desc } });
		expect(screen.queryByRole("rowheader")).toBeNull();
	});
});

describe("a row", () => {
	it("names the broken rules, the mistake and the note", () => {
		show({
			trades: [
				trade(1, {
					mistake: "Moved Stop Loss",
					notes: "Never again.",
					ruleCheck: {
						outcomes: [
							{ kind: RiskRuleKind.DailyLoss, outcome: RuleOutcome.Violated },
							{ kind: RiskRuleKind.Cooldown, outcome: RuleOutcome.Pass },
						],
					} as unknown as Trade["ruleCheck"],
				}),
			],
		});
		expect(
			screen.getByRole("img", { name: "Broken: daily loss" }),
		).toBeTruthy();
		// Once under the symbol for a narrow list, once in its own column.
		expect(screen.getAllByText("Never again.")).toHaveLength(2);
		expect(rowOf("SYM1 Long").textContent).toContain("Moved stop. ");
	});

	it("says whether a closed trade is reviewed", () => {
		show({
			trades: [
				trade(1, { isReviewed: true }),
				trade(2, { isReviewed: false }),
				trade(3, { isReviewed: false, status: TradeStatus.Open }),
			],
		});
		const marks = (name: string) =>
			within(rowOf(name))
				.queryAllByText(/eviewed$/)
				.map((mark) => mark.textContent);
		expect(marks("SYM1 Long")).toEqual(["Reviewed"]);
		expect(marks("SYM2 Long")).toEqual(["Not reviewed"]);
		expect(marks("SYM3 Long")).toEqual([]);
	});

	it("opens next to the list, and Enter on the open one goes to its page", () => {
		const { onPeek } = show({ openId: 1 });
		fireEvent.click(linkOf(2), { detail: 1 });
		expect(onPeek).toHaveBeenCalledWith(2);
		expect(followed).not.toHaveBeenCalled();
		fireEvent.click(linkOf(1), { detail: 0 });
		expect(followed).toHaveBeenCalledOnce();
	});

	it("opens its page where there is no room for the panel, and in a new tab", () => {
		const { onPeek } = show();
		fireEvent.click(linkOf(1), { metaKey: true, detail: 1 });
		expect(onPeek).not.toHaveBeenCalled();
		expect(followed).toHaveBeenCalledOnce();
	});

	it("moves with the up and down keys, and takes the panel with it", () => {
		const { onPeek } = show({ openId: 1 });
		expect(linkOf(1).tabIndex).toBe(0);
		expect(linkOf(2).tabIndex).toBe(-1);
		linkOf(1).focus();
		fireEvent.keyDown(linkOf(1), { key: "ArrowDown" });
		expect(document.activeElement).toBe(linkOf(2));
		expect(linkOf(2).tabIndex).toBe(0);
		expect(onPeek).toHaveBeenCalledWith(2);
		fireEvent.keyDown(linkOf(2), { key: "ArrowDown" });
		expect(document.activeElement).toBe(linkOf(2));
	});
});

describe("the selection", () => {
	it("checks a trade without opening it, with the box or the space key", () => {
		const { selection, onPeek } = show({
			selection: {
				selectedIds: new Set([1]),
				isSelecting: true,
			},
		});
		fireEvent.click(
			screen.getByRole("checkbox", { name: "Select SYM2 trade" }),
		);
		fireEvent.keyDown(linkOf(2), { key: " " });
		expect(selection.onToggle.mock.calls).toEqual([[2], [2]]);
		expect(onPeek).not.toHaveBeenCalled();
		const pageBox = screen.getByRole("checkbox", {
			name: "Select all trades on this page",
		});
		expect(pageBox.getAttribute("data-state")).toBe("indeterminate");
		fireEvent.click(pageBox);
		expect(selection.onTogglePage).toHaveBeenCalledWith([1, 2], true);
	});

	it("checks a trade with a press on its row after Select trades", () => {
		const { selection, onPeek } = show({
			selection: {
				isSelecting: true,
				isRowToggle: true,
			},
		});
		fireEvent.click(linkOf(2), { detail: 1 });
		expect(selection.onToggle).toHaveBeenCalledWith(2);
		expect(onPeek).not.toHaveBeenCalled();
		expect(followed).not.toHaveBeenCalled();
	});
});
