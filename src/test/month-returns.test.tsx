// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { formatNarrowResult } from "@/components/calendar/calendar-money";
import { FigureOverTime } from "@/components/insights/figure-over-time";
import { MonthReturns } from "@/components/insights/month-returns";
import { HiddenAmountsContext } from "@/hooks/use-money";
import { formatMoney } from "@/lib/currency";
import { FigureStep, figurePoints } from "@/lib/figure-over-time";
import type { MonthResult } from "@/lib/monthly-results";
import { UTC_DAY } from "@/lib/trading-day";
import { insightTrade } from "./insight-trade-fixture";
import { setSearch } from "./router-mock";

vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => ({}) }));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({ timeZone: "UTC", dayEndsAt: 0 }),
}));
vi.mock("@/hooks/use-insights", () => ({
	useInsightScope: () => ({ scope: {} }),
}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

const month = (patch: Partial<MonthResult>): MonthResult => ({
	month: "2026-02",
	amount: 100,
	percent: 10,
	noPercent: null,
	startBalance: 1000,
	netDeposits: 0,
	closedTrades: 3,
	withoutResult: 0,
	differsFromTrades: false,
	...patch,
});
const MONTHS = [
	month({
		month: "2026-01",
		amount: 250.5,
		percent: null,
		noPercent: "started-in-month",
		startBalance: 0,
	}),
	month({}),
	month({ month: "2026-03", amount: -20, percent: -2, closedTrades: 0 }),
];
const show = (isHidden = false) =>
	render(
		<HiddenAmountsContext.Provider value={isHidden}>
			<MonthReturns months={MONTHS} hasAdjustments={false} />
		</HiddenAmountsContext.Provider>,
	);
const cells = () =>
	within(within(screen.getByRole("table")).getAllByRole("row")[1])
		.getAllByRole("cell")
		.map((cell) => cell.textContent);

beforeEach(() => setSearch({ period: "90d", symbol: "AAPL" }));

it("shows a percent, or the amount with the reason, and leaves an empty month empty", () => {
	show();
	expect(cells()).toEqual([
		"+$251",
		"+10.0%",
		"-2.0%",
		...Array(9).fill("No result"),
		"+$331",
	]);
	expect(
		screen.getByText(/^No percent for Jan 2026: the first deposit/),
	).toBeTruthy();
	expect(screen.getByText(/^No trade closed in Mar 2026/)).toBeTruthy();
	fireEvent.click(screen.getByRole("radio", { name: "Amount" }));
	expect(cells().slice(0, 3)).toEqual(["+$251", "+$100", "-$20"]);
	expect(screen.queryByText(/^No percent/)).toBeNull();
});

it("opens the days of the month on Trades, and a month of partial exits on Calendar", () => {
	show();
	const table = within(screen.getByRole("table"));
	expect(
		table.getByRole("link", { name: /^Feb 2026, \+\$100\.00, \+10\.0%/ }),
	).toHaveProperty(
		"href",
		expect.stringMatching(
			/\/trades\?symbol=AAPL&period=custom&dateFrom=2026-02-01&dateTo=2026-02-28$/,
		),
	);
	expect(
		table.getByRole("link", { name: /no trade closed.*Open in Calendar$/ }),
	).toHaveProperty("href", expect.stringMatching(/year=2026&month=3$/));
});

it("hides each amount and keeps the percent", () => {
	const { container } = show(true);
	expect(container.innerHTML).not.toMatch(/\$\d/);
	expect(cells().slice(0, 2)).toEqual(["+••••", "+10.0%"]);
});

/** Opens the menu of "Over time" with the keyboard, and takes one of its choices. */
const choose = (name: string) => {
	fireEvent.keyDown(
		screen.getByRole("button", { name: / by (month|week)$/, hidden: true }),
		{ key: "Enter" },
	);
	fireEvent.click(screen.getByText(name, { selector: "[role^=menuitem]" }));
	fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
};

const overTime = (count: number) => {
	const trades = Array.from({ length: count }, (_, index) => ({
		...insightTrade(
			index,
			`2026-0${index < 20 ? 1 : 2}-05T10:00:00Z`,
			index % 2 ? 10 : -5,
		),
		clock: UTC_DAY,
	}));
	return {
		week: figurePoints(trades, FigureStep.Week, 1),
		month: figurePoints(trades, FigureStep.Month, 1),
	};
};

it("names both years of a week that crosses them", () => {
	setSearch({ period: "all" });
	const trade = {
		...insightTrade(1, "2026-12-30T10:00:00Z", 5),
		clock: UTC_DAY,
	};
	const week = figurePoints([trade], FigureStep.Week, 1);
	render(<FigureOverTime overTime={{ week, month: week }} />);
	choose("By week");
	expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toContain(
		"Dec 28, 2026 to Jan 3, 2027",
	);
});

it.each([
	[12_345, "USD", "+$12,345"],
	[-99_999, "USD", "-$99,999"],
	[123_456, "USD", "+123K"],
	[345, "CHF", "+CHF 345"],
	[12_345, "CHF", "+12K"],
])("fits %d %s in a column as %s", (value, currency, text) => {
	expect(
		formatNarrowResult(value, currency, formatMoney).replace(/\s/, " "),
	).toBe(text);
});

it("writes a large amount short, and hides it", () => {
	const large = [month({ amount: -1_234_567, percent: null })];
	const view = (isHidden: boolean) => (
		<HiddenAmountsContext.Provider value={isHidden}>
			<MonthReturns months={large} hasAdjustments={false} />
		</HiddenAmountsContext.Provider>
	);
	const { rerender } = render(view(false));
	expect(cells()[1]).toBe("-1.2M");
	rerender(view(true));
	expect(cells()[1]).toBe("-••••");
});

it("says which point has few trades, in the line and in the table", () => {
	setSearch({ period: "all" });
	render(<FigureOverTime overTime={overTime(25)} />);
	const line = screen.getByRole("slider", { name: /^Win rate by month/ });
	expect(line.getAttribute("aria-valuetext")).toBe(
		"Feb 2026: 40%, 5 trades. Few trades",
	);
	fireEvent.keyDown(line, { key: "Home" });
	expect(line.getAttribute("aria-valuetext")).toBe("Jan 2026: 50%, 20 trades");

	expect(
		screen.getByText("Few trades: a hollow point has fewer than 20."),
	).toBeTruthy();
	choose("Show as a table");
	const rows = screen.getAllByRole("row").map((row) => row.textContent);
	expect(rows).toEqual([
		"DaysTradesWin rate",
		"Jan 20262050%",
		"Feb 2026Few trades540%",
	]);
	expect(
		screen.getByText("Few trades: a grey row has fewer than 20."),
	).toBeTruthy();
	choose("Average R");
	expect(screen.getByText(/^No closed trade here has an R/)).toBeTruthy();
});

it("leaves out the months without a result where the months are blocks", () => {
	show();
	const year = within(screen.getByRole("region", { name: "2026" }));
	expect(
		year.getAllByRole("listitem").map((item) => item.textContent?.slice(0, 3)),
	).toEqual(["Jan", "Feb", "Mar"]);
});
