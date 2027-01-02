import { formatMoney } from "@/lib/currency";
// @vitest-environment jsdom

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	formatCompactResult,
	formatWholeResult,
} from "@/components/calendar/calendar-money";
import { DayPanel } from "@/components/calendar/day-panel";
import { MonthGrid } from "@/components/calendar/month-grid";
import type { CalendarMonth } from "@/hooks/use-calendar-month";
import {
	type CalendarDay,
	type CalendarTradeRow,
	groupTradesByDay,
	monthColumns,
	monthDays,
	monthWeeks,
	type RuleBreaks,
} from "@/lib/calendar-days";
import { scopeSearchSchema } from "@/lib/journal-search";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { outcomeOf } from "@/lib/trade-outcome";
import { UTC_DAY } from "@/lib/trading-day";

type MockLinkProps = Omit<ComponentProps<"a">, "href"> & {
	to: string;
	params?: { tradeId: string };
	search?: Record<string, unknown>;
};

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ accounts: [], activeAccount: { id: 1 }, scopeId: 1 }),
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, params, to, search, ...props }: MockLinkProps) => {
		const query = Object.entries(search ?? {})
			.filter(([, value]) => value !== undefined)
			.map(([key, value]) => `${key}=${value}`)
			.join("&");
		return (
			<a
				{...props}
				href={`${to.replace("$tradeId", params?.tradeId ?? "")}?${query}`}
			>
				{children}
			</a>
		);
	},
}));

const range = {
	from: new Date("2026-09-01T00:00:00Z"),
	to: new Date("2026-10-01T00:00:00Z"),
};
const row = (overrides: Partial<CalendarTradeRow>): CalendarTradeRow => ({
	id: 1,
	portfolioId: 1,
	symbol: "XAUUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	outcome: outcomeOf({ netPnl: overrides.netPnl ?? 1540 }),
	netPnl: 1540,
	entryDate: new Date("2026-09-10T09:00:00Z"),
	exitDate: new Date("2026-09-10T15:00:00Z"),
	...overrides,
});
const search = scopeSearchSchema.parse({ symbol: "XAU" });
const data = groupTradesByDay(
	[
		row({ notes: "Waited for the retest." }),
		row({ id: 2, netPnl: -40, exitDate: new Date("2026-09-10T16:00:00Z") }),
		row({ id: 3, netPnl: -0.3, exitDate: new Date("2026-09-11T10:00:00Z") }),
		row({
			id: 4,
			status: TradeStatus.Open,
			netPnl: null,
			exitDate: null,
			entryDate: new Date("2026-09-14T10:00:00Z"),
		}),
	],
	range,
	UTC_DAY,
);
const ruleBreaks: RuleBreaks = {
	"2026-09-10": [
		{
			version: 1,
			dayKey: "2026-09-10",
			kind: RiskRuleKind.DailyTradeCount,
			limit: 1,
			actual: 2,
			tradeId: null,
			portfolioId: 1,
		},
		{
			version: 1,
			dayKey: "2026-09-10",
			kind: RiskRuleKind.Cooldown,
			limit: 30,
			actual: 1,
			tradeId: 2,
			portfolioId: 1,
		},
	],
};

function renderGrid(hasWeekend = false) {
	const columns = monthColumns(1, hasWeekend);
	const month = {
		clock: UTC_DAY,
		data,
		ruleBreaks,
		columns,
		days: monthDays(2026, 9),
		weeks: monthWeeks(2026, 9, 1, columns),
	} as CalendarMonth;
	const onSelect = vi.fn();
	render(
		<MonthGrid
			month={month}
			search={search}
			selectedDay="2026-09-10"
			onSelect={onSelect}
		/>,
	);
	return onSelect;
}

function renderPanel(
	date: string,
	day: CalendarDay | undefined,
	isFiltered = false,
) {
	render(
		<DayPanel
			date={date}
			day={day}
			clock={UTC_DAY}
			breaks={ruleBreaks[date] ?? []}
			isToday={false}
			search={search}
			isFiltered={isFiltered}
		/>,
	);
}

const dayButton = (name: RegExp) => screen.getByRole("button", { name });

afterEach(cleanup);

describe("MonthGrid", () => {
	it("shows a sign on each result, the state of an open day and the flag in words", () => {
		renderGrid();
		expect(dayButton(/September 10/).getAttribute("aria-label")).toBe(
			"Thursday, September 10, 2026, 2 trades, net P&L +$1,500.00, rule broken",
		);
		expect(dayButton(/September 10/).title).toBe("2 trades, 1 won, +$1,500.00");
		expect(dayButton(/September 11/).textContent).toContain("-$0.30");
		expect(dayButton(/September 14/).textContent).toContain("Open");
		expect(dayButton(/September 14/).getAttribute("aria-label")).toContain(
			"1 trade, no result",
		);
	});

	it("moves with the arrow keys and skips a hidden weekend", () => {
		renderGrid();
		const start = dayButton(/September 11/);
		act(() => start.focus());
		fireEvent.keyDown(start, { key: "ArrowRight" });
		expect(document.activeElement).toBe(dayButton(/September 14/));
		fireEvent.keyDown(dayButton(/September 14/), { key: "ArrowUp" });
		expect(document.activeElement).toBe(dayButton(/September 7/));
		fireEvent.keyDown(dayButton(/September 7/), { key: "ArrowDown" });
		fireEvent.keyDown(dayButton(/September 14/), { key: "ArrowLeft" });
		expect(document.activeElement).toBe(start);
		expect(
			screen.getAllByRole("button").filter((button) => button.tabIndex === 0),
		).toEqual([start]);
	});

	it("stays on the last day, and leaves Alt with an arrow to the browser", () => {
		renderGrid();
		const last = dayButton(/September 30/);
		act(() => last.focus());
		fireEvent.keyDown(last, { key: "ArrowRight" });
		expect(document.activeElement).toBe(last);
		expect(fireEvent.keyDown(last, { key: "ArrowLeft", altKey: true })).toBe(
			true,
		);
		expect(document.activeElement).toBe(last);
	});

	it("chooses a day and marks it", () => {
		const onSelect = renderGrid(true);
		fireEvent.click(dayButton(/Saturday, September 5/));
		expect(onSelect).toHaveBeenCalledWith("2026-09-05");
		expect(dayButton(/September 10/).getAttribute("aria-pressed")).toBe("true");
	});

	it("links a week total to its trades with the filters", () => {
		renderGrid();
		const link = screen.getByRole("link", { name: /^Week, Sep 7 – Sep 13/ });
		expect(link.getAttribute("aria-label")).toContain("net P&L +$1,499.70");
		expect(link.getAttribute("href")).toBe(
			"/trades?symbol=XAU&period=custom&dateFrom=2026-09-07&dateTo=2026-09-13",
		);
	});
});

describe("DayPanel", () => {
	it("shows the result, the trades, the notes and the broken rules", () => {
		renderPanel("2026-09-10", data["2026-09-10"]);
		expect(screen.getByText("+$1,500.00")).toBeTruthy();
		expect(screen.getByText("2 trades, 1 won")).toBeTruthy();
		expect(
			screen.getByRole("img", { name: /\+\$1,540\.00, .*\+\$1,500\.00$/ }),
		).toBeTruthy();
		expect(screen.getByText("Waited for the retest.")).toBeTruthy();
		expect(screen.getByText("Trades per day: 2 of 1")).toBeTruthy();
		expect(
			screen.getByRole("link", {
				name: "Cooldown: entry inside the 30 min wait",
			}),
		).toBeTruthy();
		const list =
			"symbol=XAU&period=custom&dateFrom=2026-09-10&dateTo=2026-09-10";
		expect(
			screen.getByRole("link", { name: "Open in Trades" }).getAttribute("href"),
		).toBe(`/trades?${list}`);
		expect(
			screen.getByRole("link", { name: /-\$40\.00/ }).getAttribute("href"),
		).toBe(`/trades/2?${list}`);
		expect(
			screen.getByRole("link", { name: "Review" }).getAttribute("href"),
		).toBe("/reviews?kind=DAILY&day=2026-09-10");
	});

	it("marks a partial exit, and offers no list of trades for it", () => {
		const partial = groupTradesByDay(
			[
				row({
					id: 7,
					status: TradeStatus.Open,
					netPnl: null,
					exitDate: null,
					realizations: [{ at: new Date("2026-09-15T10:00:00Z"), amount: 40 }],
				}),
			],
			range,
			UTC_DAY,
		);
		renderPanel("2026-09-15", partial["2026-09-15"]);
		expect(screen.getByText("1 partial exit")).toBeTruthy();
		expect(screen.getByText("Partial exit")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: /XAUUSD/ }).getAttribute("href"),
		).toBe("/trades/7?");
		expect(screen.queryByRole("link", { name: "Open in Trades" })).toBeNull();
	});

	it("colours the result of a day that is not today", () => {
		renderPanel("2026-09-11", data["2026-09-11"]);
		expect(screen.getByText("-$0.30", { selector: "p" }).className).toContain(
			"text-destructive",
		);
	});

	it("says why a day is empty, and still opens its review", () => {
		renderPanel("2026-09-22", undefined);
		expect(screen.getByText("No trades")).toBeTruthy();
		expect(screen.getByRole("link", { name: "Review" })).toBeTruthy();
		cleanup();
		renderPanel("2026-09-22", undefined, true);
		expect(screen.getByText("No trades match the filters")).toBeTruthy();
	});
});

describe("the money of a cell", () => {
	it.each([
		[485.4, "+$485", "+485"],
		[-1540, "-$1,540", "-1.5K"],
		[-15230.75, "-$15,231", "-15K"],
		[-0.3, "-$0.30", "-0.30"],
		[0, "$0", "0"],
		[999.6, "+$1,000", "+1K"],
		[1_250_000, "+$1,250,000", "+1.3M"],
	])("%d reads %s, and %s in a narrow cell", (value, whole, compact) => {
		expect(formatWholeResult(value, "USD", formatMoney)).toBe(whole);
		expect(formatCompactResult(value)).toBe(compact);
	});
});
