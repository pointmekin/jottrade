// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MonthStrip } from "@/components/period/month-strip";
import { PeriodStrip } from "@/components/period/period-strip";
import { REST_MS } from "@/hooks/use-strip-draft";
import { type ScopeSearch, scopeSearchSchema } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";

const query = vi.hoisted(() => ({
	current: {} as Record<string, unknown>,
	requests: [] as unknown[],
}));
vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({
		timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		dayEndsAt: 0,
	}),
}));
vi.mock("@/hooks/use-daily-results", () => ({
	useDailyResults: (_search: unknown, request: unknown) => {
		query.requests.push(request);
		return query.current;
	},
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));

const LOADED = {
	results: {
		"2026-12-10": { tradeCount: 2, netPnl: 47.2 },
		"2026-12-11": { tradeCount: 1, netPnl: null },
	},
	hasTrades: true,
	isFiltered: false,
	isLoading: false,
	isError: false,
	retry: vi.fn(),
};
/** 180 days on 1800px: 10px for each day. The first is 28 Jun. */
const WIDTH = 1800;
const x = (day: number) => day * 10 + 5;

beforeEach(() => {
	vi.useFakeTimers({ now: new Date(2026, 11, 24, 12) });
	query.current = LOADED;
	query.requests = [];
	vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
		left: 0,
		width: WIDTH,
	} as DOMRect);
	Element.prototype.setPointerCapture = vi.fn();
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

function renderStrip(search: Partial<ScopeSearch> = {}) {
	const onChange = vi.fn();
	const element = (value: Partial<ScopeSearch>) => (
		<PeriodStrip search={scopeSearchSchema.parse(value)} onChange={onChange} />
	);
	const view = render(element(search));
	return {
		onChange,
		show: (next: Partial<ScopeSearch>) => view.rerender(element(next)),
	};
}
const slider = () => screen.getByRole("slider");
const point = (day: number, pointerType = "mouse") => ({
	clientX: x(day),
	pointerId: 1,
	pointerType,
	isPrimary: true,
	button: 0,
});
const custom = (from: string, to: string) => ({
	preset: PeriodPreset.Custom,
	from,
	to,
});

describe("PeriodStrip", () => {
	it("opens on the last three months and says the dates", () => {
		renderStrip();

		expect(slider().getAttribute("aria-valuetext")).toBe("Sep 26 – Dec 24");
		expect(
			screen.getByRole("button", { name: /Sep 26 – Dec 24/ }),
		).toBeTruthy();
		expect(screen.getByRole("radio", { name: "3M" })).toHaveProperty(
			"checked",
			true,
		);
		expect(screen.getByText("3 trades")).toBeTruthy();
	});

	it("shows a drag at once and changes the page when it rests or ends", () => {
		const { onChange } = renderStrip();

		fireEvent.pointerDown(slider(), point(10));
		for (let day = 11; day <= 20; day++)
			fireEvent.pointerMove(slider(), point(day));
		expect(slider().getAttribute("aria-valuetext")).toBe("Jul 8 – Jul 18");
		expect(screen.getByText("0 trades")).toBeTruthy();
		expect(onChange).not.toHaveBeenCalled();

		act(() => vi.advanceTimersByTime(REST_MS));
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenLastCalledWith(
			custom("2026-07-08", "2026-07-18"),
			{ replace: false },
		);

		fireEvent.pointerMove(slider(), point(25));
		fireEvent.pointerUp(slider(), point(25));
		expect(onChange).toHaveBeenCalledTimes(2);
		expect(onChange).toHaveBeenLastCalledWith(
			custom("2026-07-08", "2026-07-23"),
			{ replace: true },
		);
		act(() => vi.advanceTimersByTime(REST_MS * 2));
		expect(onChange).toHaveBeenCalledTimes(2);
	});

	it("moves one end when the drag starts on its handle", () => {
		const { onChange } = renderStrip();

		// The three months start at day 90, so the left handle is at 900px.
		const handle = { ...point(90, "touch"), clientX: 908 };
		fireEvent.pointerDown(slider(), handle);
		fireEvent.pointerUp(slider(), handle);
		expect(onChange).not.toHaveBeenCalled();

		fireEvent.pointerDown(slider(), handle);
		fireEvent.pointerMove(slider(), point(100, "touch"));
		fireEvent.pointerUp(slider(), point(100, "touch"));
		expect(onChange).toHaveBeenCalledWith(custom("2026-10-06", "2026-12-24"), {
			replace: false,
		});
	});

	it("moves by a day, and by five with Shift", () => {
		const { onChange } = renderStrip();

		fireEvent.keyDown(slider(), { key: "ArrowLeft" });
		expect(slider().getAttribute("aria-valuetext")).toBe("Sep 25 – Dec 23");
		fireEvent.keyDown(slider(), { key: "ArrowLeft", shiftKey: true });
		expect(slider().getAttribute("aria-valuetext")).toBe("Sep 20 – Dec 18");

		act(() => vi.advanceTimersByTime(REST_MS));
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith(custom("2026-09-20", "2026-12-18"), {
			replace: false,
		});
	});

	it("lets a button win from an arrow key that waits", () => {
		const { onChange } = renderStrip();
		fireEvent.keyDown(slider(), { key: "ArrowLeft" });
		fireEvent.click(screen.getByRole("radio", { name: "1W" }));
		act(() => vi.advanceTimersByTime(REST_MS * 2));
		expect(onChange).toHaveBeenCalledTimes(1);
		expect(onChange).toHaveBeenCalledWith({ preset: PeriodPreset.Last7Days });
	});

	it("keeps the number of days when an arrow key moves all time", () => {
		const { onChange, show } = renderStrip({ period: PeriodPreset.All });
		expect(slider().getAttribute("aria-valuetext")).toBe("Jun 28 – Dec 24");
		fireEvent.keyDown(slider(), { key: "ArrowLeft" });
		act(() => vi.advanceTimersByTime(REST_MS));
		expect(onChange).toHaveBeenCalledWith(custom("2026-06-27", "2026-12-23"), {
			replace: false,
		});
		show({ period: "custom", dateFrom: "2026-06-27", dateTo: "2026-12-23" });
		expect(slider().getAttribute("aria-valuetext")).toBe("Jun 27 – Dec 23");
	});

	it("goes back to the page when a press on a handle ends without a move", () => {
		const { onChange } = renderStrip();
		fireEvent.keyDown(slider(), { key: "ArrowLeft" });
		const handle = { ...point(90), clientX: 891 };
		fireEvent.pointerDown(slider(), handle);
		fireEvent.pointerUp(slider(), handle);
		act(() => vi.advanceTimersByTime(REST_MS * 2));
		expect(onChange).not.toHaveBeenCalled();
		expect(slider().getAttribute("aria-valuetext")).toBe("Sep 26 – Dec 24");
	});

	it("lets another control win from an arrow key that waits", () => {
		const { onChange, show } = renderStrip();
		fireEvent.keyDown(slider(), { key: "ArrowLeft" });
		show({ period: "7d" });
		act(() => vi.advanceTimersByTime(REST_MS * 2));
		expect(onChange).not.toHaveBeenCalled();
		expect(slider().getAttribute("aria-valuetext")).toBe("Dec 18 – Dec 24");
	});

	it("keeps a second arrow key while the page follows the first", () => {
		const { onChange, show } = renderStrip();
		fireEvent.keyDown(slider(), { key: "ArrowLeft" });
		act(() => vi.advanceTimersByTime(REST_MS));
		fireEvent.keyDown(slider(), { key: "ArrowLeft" });
		show({ period: "custom", dateFrom: "2026-09-25", dateTo: "2026-12-23" });
		expect(slider().getAttribute("aria-valuetext")).toBe("Sep 24 – Dec 22");
		act(() => vi.advanceTimersByTime(REST_MS));
		expect(onChange).toHaveBeenLastCalledWith(
			custom("2026-09-24", "2026-12-22"),
			{ replace: false },
		);
	});

	it("keeps the chosen days when a filter leaves no trade before them", () => {
		const old = { tradeCount: 1, netPnl: 5 };
		query.current = { ...LOADED, results: { "2023-01-02": old } };
		const { show } = renderStrip({ period: PeriodPreset.All });
		fireEvent.pointerDown(slider(), point(100));
		fireEvent.pointerUp(slider(), point(110));
		const dates = {
			period: "custom",
			dateFrom: "2024-01-10",
			dateTo: "2024-03-31",
		};
		query.current = { ...LOADED, results: {} };
		show({ ...dates, symbol: "NEW" });
		expect(slider().getAttribute("aria-valuetext")).toBe(
			"Jan 10 – Mar 31, 2024",
		);
	});

	it.each([
		["all time loads", { period: PeriodPreset.All }, { isLoading: true }],
		["all time fails", { period: PeriodPreset.All }, { isError: true }],
		[
			"dates with an open start load",
			{ period: PeriodPreset.Custom, dateTo: "2026-12-01" },
			{ isLoading: true },
		],
	])(
		"does not move while the first day is not known: %s",
		(_, search, state) => {
			query.current = { ...LOADED, results: {}, ...state };
			const { onChange } = renderStrip(search);
			fireEvent.keyDown(slider(), { key: "ArrowLeft" });
			fireEvent.pointerDown(slider(), point(10));
			fireEvent.pointerUp(slider(), point(10));
			act(() => vi.advanceTimersByTime(REST_MS));
			expect(onChange).not.toHaveBeenCalled();
		},
	);

	it("ignores a second finger during a drag", () => {
		const { onChange } = renderStrip();
		fireEvent.pointerDown(slider(), point(10, "touch"));
		const second = { ...point(90, "touch"), pointerId: 2, isPrimary: false };
		fireEvent.pointerMove(slider(), second);
		fireEvent.pointerUp(slider(), second);
		expect(onChange).not.toHaveBeenCalled();
		fireEvent.pointerUp(slider(), point(20, "touch"));
		expect(onChange).toHaveBeenCalledWith(custom("2026-07-08", "2026-07-18"), {
			replace: false,
		});
	});

	it("goes back to the days of the address after the address changes", () => {
		const { show } = renderStrip();
		fireEvent.pointerDown(slider(), point(10));
		fireEvent.pointerUp(slider(), point(10));
		show({ period: "custom", dateFrom: "2026-07-08", dateTo: "2026-07-08" });
		expect(slider().getAttribute("aria-valuetext")).toBe("Jul 8");
		show({});
		expect(slider().getAttribute("aria-valuetext")).toBe("Sep 26 – Dec 24");
	});

	it("does not ask for other bars during a drag or for a period inside the strip", () => {
		const { show } = renderStrip();
		fireEvent.pointerDown(slider(), point(10));
		fireEvent.pointerMove(slider(), point(30));
		fireEvent.pointerUp(slider(), point(30));
		show({ period: "7d" });
		expect(new Set(query.requests.map((r) => JSON.stringify(r))).size).toBe(1);
	});

	it.each([
		["1W", PeriodPreset.Last7Days],
		["1M", PeriodPreset.Last30Days],
		["6M", PeriodPreset.Last180Days],
	])("chooses %s with its button", (name, preset) => {
		const { onChange } = renderStrip();
		fireEvent.click(screen.getByRole("radio", { name }));
		expect(onChange).toHaveBeenCalledWith({ preset });
	});

	it.each([
		["This month", PeriodPreset.ThisMonth],
		["Last month", PeriodPreset.LastMonth],
		["Year to date", PeriodPreset.YearToDate],
		["Last year", PeriodPreset.LastYear],
		["All time", PeriodPreset.All],
	])("chooses %s in the menu", (name, preset) => {
		const { onChange } = renderStrip();
		fireEvent.click(screen.getByRole("button", { name: /^Period:/ }));
		fireEvent.click(screen.getByRole("button", { name }));
		expect(onChange).toHaveBeenCalledWith({ preset });
	});

	it("takes custom dates and refuses a wrong order", () => {
		const { onChange } = renderStrip();
		fireEvent.click(screen.getByRole("button", { name: /^Period:/ }));
		const set = (label: string, value: string) =>
			fireEvent.change(screen.getByLabelText(label), { target: { value } });
		const submit = () =>
			fireEvent.click(screen.getByRole("button", { name: "Show these days" }));

		set("From", "2026-03-09");
		set("To", "2026-03-01");
		submit();
		expect(screen.getByRole("alert").textContent).toContain("before");
		expect(onChange).not.toHaveBeenCalled();

		set("To", "2026-03-20");
		submit();
		expect(onChange).toHaveBeenCalledWith(custom("2026-03-09", "2026-03-20"));
	});

	it("refuses a year with two digits, and still shows a link that has one", () => {
		const { onChange } = renderStrip({
			period: "custom",
			dateFrom: "0026-03-01",
			dateTo: "0202-03-01",
		});
		expect(slider().getAttribute("aria-valuetext")).toContain("1970");
		fireEvent.click(screen.getByRole("button", { name: /^Period:/ }));
		fireEvent.change(screen.getByLabelText("From"), {
			target: { value: "0026-03-01" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Show these days" }));
		expect(screen.getByRole("alert").textContent).toContain("1970");
		expect(onChange).not.toHaveBeenCalled();
	});

	it("stays on the page for a year after its limits", () => {
		renderStrip({
			period: "custom",
			dateFrom: "2026-01-01",
			dateTo: "9999-12-31",
		});
		expect(slider().getAttribute("aria-valuetext")).toContain("2100");
	});

	it("fills the first day in the menu when it is known, and keeps what the trader typed", () => {
		query.current = { ...LOADED, results: {}, isLoading: true };
		const { show } = renderStrip({ period: PeriodPreset.All });
		fireEvent.click(screen.getByRole("button", { name: /^Period:/ }));
		expect(screen.getByLabelText("From")).toHaveProperty("value", "");
		fireEvent.change(screen.getByLabelText("To"), {
			target: { value: "2025-05-05" },
		});
		query.current = {
			...LOADED,
			results: { "2023-01-02": { tradeCount: 1, netPnl: 5 } },
		};
		show({ period: PeriodPreset.All });
		expect(screen.getByLabelText("From")).toHaveProperty("value", "2023-01-02");
		expect(screen.getByLabelText("To")).toHaveProperty("value", "2025-05-05");
	});

	it("shows the date and the result of the day under the mouse", () => {
		renderStrip();
		fireEvent.pointerMove(slider(), point(165));
		expect(screen.getByText("+$47.20").parentElement?.textContent).toBe(
			"Dec 10+$47.20",
		);
		fireEvent.pointerMove(slider(), point(166));
		expect(screen.getByText("No result yet")).toBeTruthy();
		fireEvent.pointerMove(slider(), point(167));
		expect(screen.getByText("No trades")).toBeTruthy();
	});

	it.each([
		[{ hasTrades: false }, "No trades on this account yet"],
		[{ isFiltered: true }, "No trades match the filters in these days"],
		[{}, "No trades in these days"],
	])("says why the strip is empty %o", (state, text) => {
		query.current = { ...LOADED, results: {}, ...state };
		renderStrip();
		expect(screen.getByText(text)).toBeTruthy();
	});

	it("offers another try when the results do not load, and still chooses days", () => {
		query.current = { ...LOADED, results: {}, isError: true };
		const { onChange } = renderStrip();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		expect(LOADED.retry).toHaveBeenCalled();
		fireEvent.click(screen.getByRole("radio", { name: "1W" }));
		expect(onChange).toHaveBeenCalled();
	});
});

it("picks a month on Calendar", () => {
	const onMonthChange = vi.fn();
	render(
		<MonthStrip
			search={scopeSearchSchema.parse({})}
			year={2026}
			month={12}
			onMonthChange={onMonthChange}
		/>,
	);
	expect(slider().getAttribute("aria-valuetext")).toBe("Dec 1 – Dec 24");
	expect(screen.queryByRole("radio")).toBeNull();

	fireEvent.pointerDown(slider(), point(70));
	fireEvent.pointerUp(slider(), point(70));
	expect(onMonthChange).toHaveBeenCalledWith(2026, 8, { replace: false });

	fireEvent.keyDown(slider(), { key: "ArrowLeft" });
	act(() => vi.advanceTimersByTime(REST_MS));
	expect(onMonthChange).toHaveBeenLastCalledWith(2026, 7, { replace: false });
});

it("stays on the first month of the strip during a slow press", () => {
	const onMonthChange = vi.fn();
	const element = (month: number) => (
		<MonthStrip
			search={scopeSearchSchema.parse({})}
			year={2026}
			month={month}
			onMonthChange={onMonthChange}
		/>
	);
	const { rerender } = render(element(12));
	fireEvent.pointerDown(slider(), point(0));
	act(() => vi.advanceTimersByTime(REST_MS));
	expect(onMonthChange).toHaveBeenCalledWith(2026, 6, { replace: false });
	rerender(element(6));
	fireEvent.pointerUp(slider(), point(0));
	expect(onMonthChange).toHaveBeenCalledTimes(1);
});
