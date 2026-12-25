// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenPositionSummary } from "@/components/broker/open-position-summary";
import { Broker } from "@/lib/broker";
import {
	describePriceAge,
	type OpenPositionPrice,
	PriceGap,
} from "@/lib/open-position";

const position = vi.hoisted(() => ({ data: null as unknown }));
const syncNow = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({ timeZone: "Asia/Bangkok", dayEndsAt: 5 }),
}));
vi.mock("@/hooks/use-broker", () => ({
	useOpenPosition: () => ({ data: position.data, isPending: false }),
	useSyncBroker: () => ({ isPending: false, mutate: syncNow }),
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));

const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const secondsAgo = (seconds: number) =>
	new Date(NOW - seconds * 1000).toISOString();

const priced: OpenPositionPrice = {
	price: "3150.5",
	floatingResult: "25.25",
	gap: null,
	readAt: secondsAgo(30),
	broker: Broker.Binance,
	connectionId: 7,
};
const unpriced: OpenPositionPrice = {
	...priced,
	price: null,
	floatingResult: null,
	readAt: null,
};

function show(data: OpenPositionPrice) {
	position.data = data;
	render(
		<OpenPositionSummary
			trade={{ id: 1, portfolioId: 2, symbol: "ETHUSDT" }}
		/>,
	);
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(NOW);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("price age", () => {
	it("starts after one minute", () => {
		expect(describePriceAge(secondsAgo(60), NOW)).toBeNull();
		expect(describePriceAge(secondsAgo(61), NOW)).toBe("1 minute old");
		expect(describePriceAge(secondsAgo(119), NOW)).toBe("1 minute old");
		expect(describePriceAge(secondsAgo(26 * 3600), NOW)).toBe("1 day old");
	});

	it("does not give a future price an age", () => {
		expect(describePriceAge(secondsAgo(-5), NOW)).toBeNull();
	});
});

describe("open position on the trade page", () => {
	it("shows the result and the price, and the age once it is more than one minute", () => {
		show(priced);
		expect(screen.getByText("+$25.25")).toBeTruthy();
		expect(screen.getByText(/^Price 3,150\.50/).textContent).not.toContain(
			"old",
		);
		act(() => vi.advanceTimersByTime(45_000));
		expect(screen.getByText(/^Price 3,150\.50/).textContent).toContain(
			"1 minute old",
		);
	});

	it("syncs the connection of the trade", () => {
		show(priced);
		screen.getByRole("button", { name: "Sync now" }).click();
		expect(syncNow).toHaveBeenCalledWith(7);
	});

	it.each([
		[PriceGap.Manual, /logged this trade by hand/],
		[PriceGap.FromFile, /came from a file/],
		[PriceGap.Disconnected, /Binance is not connected/],
	])("says why a trade without a sync has no price: %s", (gap, text) => {
		show({ ...unpriced, gap, connectionId: null });
		expect(screen.getByText(text)).toBeTruthy();
		expect(screen.queryByText(/\$/)).toBeNull();
		expect(screen.queryByRole("button", { name: "Sync now" })).toBeNull();
	});

	it("says that JotTrade calculates an Exness result, and what is not in it", () => {
		const text = /JotTrade calculates this result.*Swap and commission are not/;
		show(priced);
		expect(screen.queryByText(text)).toBeNull();
		cleanup();
		show({ ...priced, broker: Broker.Exness });
		expect(screen.getByText(text)).toBeTruthy();
	});

	it.each([
		[PriceGap.OtherQuote, /ETHUSDT is not quoted in USD/],
		[PriceGap.NoResult, /could not get the data for a result from Exness/],
	])("shows an Exness price without a result: %s", (gap, text) => {
		show({ ...priced, broker: Broker.Exness, floatingResult: null, gap });
		expect(screen.getByText(/^Price 3,150\.50/)).toBeTruthy();
		expect(screen.getByText(text)).toBeTruthy();
		expect(screen.queryByText(/JotTrade calculates this/)).toBeNull();
	});

	it("keeps the price when only the result is missing", () => {
		show({ ...priced, floatingResult: null, gap: PriceGap.OtherCurrency });
		expect(screen.getByText(/^Price 3,150\.50/)).toBeTruthy();
		expect(screen.getByText(/not in USD/)).toBeTruthy();
		expect(screen.queryByText(/\$/)).toBeNull();
	});
});
