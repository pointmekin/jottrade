// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TradeChart } from "@/components/journal/trade-chart";
import { Broker } from "@/lib/broker";
import { ChartView } from "@/lib/chart-view";
import { ExecutionKind } from "@/lib/position";
import { ChartSize } from "@/lib/price-chart";
import { EARLY_EXIT, type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import {
	type Candle,
	type CandleAnswer,
	CandleFix,
	CandlePrice,
	CandleSize,
	CandleStatus,
} from "@/lib/trade-candles";
import { getTradeCandles } from "@/server/candleActions";
import { getChartView, updateChartView } from "@/server/chartPreferenceActions";
import { saveTradeMistake } from "@/server/tradeReviewActions";

vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({
		timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		dayEndsAt: 0,
	}),
}));
vi.mock("@tanstack/react-router", async (original) => ({
	CatchBoundary: (await original<typeof import("@tanstack/react-router")>())
		.CatchBoundary,
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));
vi.mock("@/hooks/use-broker", () => ({ useOpenPosition: () => ({}) }));
vi.mock("@/hooks/use-was-seen", () => ({ useWasSeen: () => true }));
vi.mock("@/server/candleActions", () => ({ getTradeCandles: vi.fn() }));
vi.mock("@/server/chartPreferenceActions", () => ({
	getChartView: vi.fn(),
	updateChartView: vi.fn(),
}));
const tradingView = vi.hoisted(() => ({ hasFailed: false }));
// jsdom has no canvas, so e2e/broker.spec.ts proves the drawing.
vi.mock("@/components/journal/tradingview-chart", () => ({
	TradingViewChart: () => {
		if (tradingView.hasFailed) throw new Error("no library");
		return <p>TradingView canvas</p>;
	},
}));
vi.mock("@/server/positionActions", () => ({}));
vi.mock("@/server/tradeReviewActions", () => ({ saveTradeMistake: vi.fn() }));

const MINUTE_MS = CandleSize.OneMinute;
const START = Date.UTC(2026, 10, 2, 9, 0);
const at = (minutes: number) => new Date(START + minutes * MINUTE_MS);

const trade: Trade & { portfolioId: number } = {
	id: 1,
	portfolioId: 7,
	symbol: "EURUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: at(2.5),
	exitDate: at(5.5),
	entryPrice: "1.10",
	exitPrice: "1.12",
	quantity: "1",
	netPnl: "2000",
	returnPercent: "1.82",
	initialStopPrice: "1.09",
	initialTargetPrice: "1.14",
	brokerSource: "exness_api",
};

/** Rises by 0.01 each minute, so the target of 1.14 comes after the exit. */
const candles = Array.from({ length: 10 }, (_, index): Candle => {
	const open = 1.08 + index * 0.008;
	return [at(index).getTime(), open, open + 0.01, open - 0.001, open + 0.008];
});
const ready: CandleAnswer = {
	status: CandleStatus.Ready,
	chart: {
		broker: Broker.Exness,
		size: CandleSize.OneMinute,
		price: CandlePrice.Bid,
		candles,
		fills: [
			{
				kind: ExecutionKind.Entry,
				at: at(2.5).toISOString(),
				price: "1.10",
			},
			{ kind: ExecutionKind.Exit, at: at(5.5).toISOString(), price: "1.12" },
		],
		from: at(0).getTime(),
		to: at(10).getTime(),
		readAt: at(60).getTime(),
	},
};

function show(change: Partial<Trade> = {}, size?: ChartSize) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<TradeChart trade={{ ...trade, ...change }} size={size} />
		</QueryClientProvider>,
	);
}

beforeEach(() => {
	vi.mocked(getTradeCandles).mockReset().mockResolvedValue(ready);
	vi.mocked(saveTradeMistake).mockReset();
	vi.mocked(getChartView).mockReset().mockResolvedValue(ChartView.JotTrade);
	vi.mocked(updateChartView).mockReset().mockResolvedValue(ChartView.JotTrade);
	tradingView.hasFailed = false;
});

describe("the chart of a trade", () => {
	it("shows the price line first, and then the candles with their source", async () => {
		show();
		expect(screen.getByText("Loading candles")).toBeTruthy();
		expect(
			screen.getByRole("img", {
				name: /^Target 1\.14000 USD; Exit 1\.12000 USD/,
			}),
		).toBeTruthy();
		await screen.findByText("Exness, 1-minute candles, bid price");
		expect(
			screen.getByRole("region", {
				name: "Price chart of EURUSD. Exness, 1-minute candles, bid price",
			}),
		).toBeTruthy();
		expect(getTradeCandles).toHaveBeenCalledWith({ data: { tradeId: 1 } });
	});

	it("asks for no candles for a trade that no broker recorded", () => {
		show({ brokerSource: null });
		expect(getTradeCandles).not.toHaveBeenCalled();
		expect(screen.queryByText(/candles/i)).toBeNull();
		expect(
			screen.getByRole("img", {
				name: /^Target 1\.14000 USD; Exit 1\.12000 USD/,
			}),
		).toBeTruthy();
	});

	it("keeps the price line after a failure, and reads again when asked", async () => {
		vi.mocked(getTradeCandles).mockResolvedValueOnce({
			status: CandleStatus.Failed,
		});
		show();
		await screen.findByText(/Candles did not load/);
		expect(getTradeCandles).toHaveBeenCalledTimes(1);
		expect(screen.queryByText(/after you left/)).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		await screen.findByText("Exness, 1-minute candles, bid price");
	});

	it("handles a server that does not answer as a failure", async () => {
		vi.mocked(getTradeCandles).mockRejectedValueOnce(new Error("offline"));
		show();
		expect(
			await screen.findByRole("button", { name: "Try again" }),
		).toBeTruthy();
	});

	it("says nothing when the trader can do nothing about it", async () => {
		vi.mocked(getTradeCandles).mockResolvedValue({
			status: CandleStatus.None,
			fix: null,
		});
		show();
		await waitFor(() =>
			expect(screen.queryByText("Loading candles")).toBeNull(),
		);
		expect(screen.queryByText(/candles/i)).toBeNull();
	});

	it.each([
		[CandleFix.Reconnect, "Connect Exness"],
		[CandleFix.NewKey, "Check the key"],
	])("links to the brokers for the fix %s", async (kind, name) => {
		vi.mocked(getTradeCandles).mockResolvedValue({
			status: CandleStatus.None,
			fix: { kind, broker: Broker.Exness },
		});
		show();
		const link = await screen.findByRole("link", { name });
		expect(link.getAttribute("href")).toBe("/settings/brokers");
	});

	it("reads each candle with the keyboard", async () => {
		show();
		const slider = await screen.findByRole("slider", { name: "Candle" });
		fireEvent.focus(slider);
		expect(slider.getAttribute("aria-valuenow")).toBe("10");
		fireEvent.keyDown(slider, { key: "ArrowLeft" });
		expect(slider.getAttribute("aria-valuenow")).toBe("9");
		fireEvent.keyDown(slider, { key: "Home" });
		expect(slider.getAttribute("aria-valuetext")).toMatch(
			/Open 1\.08.*High 1\.09.*Low 1\.079.*Close 1\.088/,
		);
		fireEvent.keyDown(slider, { key: "PageUp" });
		expect(slider.getAttribute("aria-valuenow")).toBe("10");
	});

	it("gives the same facts as text", async () => {
		show();
		const button = await screen.findByRole("button", { name: "Show as text" });
		fireEvent.click(button);
		expect(button.getAttribute("aria-expanded")).toBe("true");
		const terms = [...document.querySelectorAll("dt")].map(
			(term) => term.textContent,
		);
		expect(terms).toEqual(
			expect.arrayContaining(["Source", "Entry", "Exit", "Stop", "Target"]),
		);
	});

	it("puts all facts into the name of a small chart", async () => {
		show({}, ChartSize.Panel);
		await screen.findByRole("img", {
			name: /Source: Exness, 1-minute candles, bid price.*Entry: 1\.10/,
		});
		expect(screen.queryByRole("button", { name: "Show as text" })).toBeNull();
	});
});

describe("the choice of chart", () => {
	const choice = (name: string) =>
		screen.findByRole<HTMLInputElement>("radio", { name });

	it("starts with the JotTrade chart, and saves another choice", async () => {
		show();
		expect((await choice("JotTrade")).checked).toBe(true);
		vi.mocked(updateChartView).mockReturnValue(new Promise(() => {}) as never);
		fireEvent.click(await choice("TradingView"));
		await screen.findByText("TradingView canvas");
		expect(updateChartView).toHaveBeenCalledWith({
			data: { view: ChartView.TradingView },
		});
		expect(screen.queryByRole("slider")).toBeNull();
		expect(
			screen
				.getByRole("link", { name: /TradingView Lightweight Charts/ })
				.getAttribute("href"),
		).toBe("https://www.tradingview.com/");
	});

	it("opens with the saved choice, and not with the other chart first", async () => {
		let answer: (view: ChartView) => void = () => {};
		vi.mocked(getChartView).mockReturnValue(
			new Promise<ChartView>((resolve) => {
				answer = resolve;
			}) as never,
		);
		show();
		await waitFor(() => expect(getTradeCandles).toHaveBeenCalled());
		expect(screen.queryByRole("slider")).toBeNull();
		answer(ChartView.TradingView);
		await screen.findByText("TradingView canvas");
		expect((await choice("TradingView")).checked).toBe(true);
	});

	it("goes back to the saved chart when the save fails", async () => {
		vi.mocked(updateChartView).mockRejectedValue(new Error("Try later."));
		show();
		fireEvent.click(await choice("TradingView"));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Your chart choice wasn't saved. Try later.",
		);
		expect((await choice("JotTrade")).checked).toBe(true);
		expect(screen.getByRole("slider", { name: "Candle" })).toBeTruthy();
	});

	it("shows the JotTrade chart when the choice cannot be read", async () => {
		vi.mocked(getChartView).mockRejectedValue(new Error("offline"));
		show();
		// It asks one more time, after a second.
		const jotTrade = await screen.findByRole<HTMLInputElement>(
			"radio",
			{ name: "JotTrade" },
			{ timeout: 4000 },
		);
		expect(jotTrade.checked).toBe(true);
	});

	it("shows the JotTrade chart when the library does not load", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		tradingView.hasFailed = true;
		vi.mocked(getChartView).mockResolvedValue(ChartView.TradingView);
		show();
		await screen.findByText(/The TradingView chart didn't load/);
		expect(screen.getByRole("slider", { name: "Candle" })).toBeTruthy();
		vi.mocked(console.error).mockRestore();
	});

	it("leaves a small chart and a trade without candles as they are", async () => {
		vi.mocked(getChartView).mockResolvedValue(ChartView.TradingView);
		show({}, ChartSize.Panel);
		await screen.findByRole("img", { name: /Source: Exness/ });
		show({ brokerSource: null });
		expect(screen.queryByRole("radiogroup", { name: "Chart" })).toBeNull();
		expect(getChartView).not.toHaveBeenCalled();
	});
});

describe("mark as early exit", () => {
	it("is only an offer, and sets the mistake when the trader presses it", async () => {
		show();
		await screen.findByText(/reached your target within .* after you left/);
		expect(saveTradeMistake).not.toHaveBeenCalled();
		vi.mocked(saveTradeMistake).mockReturnValue(new Promise(() => {}) as never);
		fireEvent.click(screen.getByRole("button", { name: "Mark as early exit" }));
		await screen.findByText(/Marked as early exit/);
		expect(saveTradeMistake).toHaveBeenCalledWith({
			data: { id: 1, expected: [""], mistake: EARLY_EXIT },
		});
	});

	it("takes the mark back", async () => {
		show({ mistake: EARLY_EXIT });
		vi.mocked(saveTradeMistake).mockReturnValue(new Promise(() => {}) as never);
		fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
		await waitFor(() =>
			expect(saveTradeMistake).toHaveBeenCalledWith({
				data: { id: 1, expected: [EARLY_EXIT], mistake: "" },
			}),
		);
	});

	it("says when the mark was not saved", async () => {
		vi.mocked(saveTradeMistake).mockRejectedValue(new Error("Try later."));
		show();
		fireEvent.click(
			await screen.findByRole("button", { name: "Mark as early exit" }),
		);
		expect((await screen.findByRole("alert")).textContent).toBe(
			"The mistake was not saved. Try later.",
		);
		expect(screen.queryByText(/Marked as early exit/)).toBeNull();
	});

	it("keeps the other mistakes", async () => {
		vi.mocked(saveTradeMistake).mockReturnValue(new Promise(() => {}) as never);
		show({ mistake: "Revenge Trading" });
		fireEvent.click(
			await screen.findByRole("button", { name: "Mark as early exit" }),
		);
		await waitFor(() =>
			expect(saveTradeMistake).toHaveBeenCalledWith({
				data: {
					id: 1,
					expected: ["Revenge Trading"],
					mistake: `Revenge Trading,${EARLY_EXIT}`,
				},
			}),
		);
	});
});
