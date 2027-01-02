// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenPositionRow } from "@/components/home/open-position-row";
import { WinLossBars } from "@/components/home/win-loss-bars";
import { TradeSide } from "@/lib/trade";
import type { OpenPosition } from "@/server/homeActions";

vi.mock("@tanstack/react-router", () => ({ Link: "a" }));
vi.mock("@/components/broker/sync-now", () => ({ SyncNow: () => null }));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-trade-account", () => ({ useTradeAccount: () => null }));

afterEach(cleanup);

const position = (price: string | null) =>
	({
		id: 1,
		symbol: "XAUUSD",
		side: TradeSide.Long,
		entryPrice: "100",
		stopLoss: "90",
		takeProfit: "120",
		quantity: "1",
		price,
		floatingResult: null,
	}) as unknown as OpenPosition;

const line = (price: string | null) =>
	render(
		<ul>
			<OpenPositionRow position={position(price)} />
		</ul>,
	).container.querySelector("[aria-hidden]");

describe("the line of an open trade", () => {
	it("shows only with a price, because one tick alone says nothing", () => {
		expect(line("110")).toBeTruthy();
		cleanup();
		expect(line(null)).toBeNull();
	});
});

describe("WinLossBars", () => {
	const bars = (won: number | null, lost: number | null) =>
		[
			...render(
				<WinLossBars won={won} lost={lost} format={String} />,
			).container.querySelectorAll<HTMLElement>("[style*=width]"),
		].map(({ style }) => [style.left, style.width]);

	it("draws the two amounts from one zero line, on one scale", () => {
		expect(bars(150, -50)).toEqual([
			["25%", "75%"],
			["0%", "25%"],
		]);
	});

	it("leaves out the side that no trade has", () => {
		expect(bars(150, null)).toEqual([["0%", "100%"]]);
	});
});
