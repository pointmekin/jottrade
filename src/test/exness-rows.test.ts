import { describe, expect, it } from "vitest";
import { BROKER_RECORD_COLUMN, type StoredDeal } from "@/lib/broker-ledger";
import { buildExnessRows, type OpenPosition } from "@/lib/exness-rows";

const deal = (
	dealId: string,
	type: string,
	values: Partial<StoredDeal> = {},
): StoredDeal => ({
	dealId,
	type,
	positionId: "500",
	time: `2026-10-0${dealId}T10:00:00.000Z`,
	direction: null,
	symbol: "EURUSD",
	volume: null,
	price: null,
	profit: "0",
	commission: null,
	stopLoss: null,
	takeProfit: null,
	closeReason: null,
	storedAt: 0,
	isProcessed: false,
	...values,
});
const open = (id: string, volume: string, values: Partial<StoredDeal> = {}) =>
	deal(id, "open", { direction: "buy", volume, price: "1.1", ...values });
const close = (id: string, volume: string, values: Partial<StoredDeal> = {}) =>
	deal(id, "close", { direction: "sell", volume, price: "1.2", ...values });
const position = (volume: string): OpenPosition => ({
	positionId: "500",
	direction: "buy",
	symbol: "EURUSD",
	volume,
	openPrice: "1.1",
	time: "2026-10-01T10:00:00.000Z",
});
const build = (
	deals: StoredDeal[],
	openPositions: OpenPosition[] = [],
	knownEntries = new Map(),
) => buildExnessRows({ accountId: "7", deals, openPositions, knownEntries });

describe("rows from Exness deals", () => {
	it("makes one trade from an open and a close, whatever their order", () => {
		const { trades, adjustments } = build([
			close("2", "0.1", { profit: "50", closeReason: "tp" }),
			open("1", "0.1", { stopLoss: "1.05" }),
		]);

		expect(adjustments).toEqual([]);
		expect(trades).toEqual([
			expect.objectContaining({
				ticket: "500",
				type: "buy",
				lots: "0.1",
				opening_time_utc: "2026-10-01T10:00:00.000Z",
				closing_time_utc: "2026-10-02T10:00:00.000Z",
				profit: "50",
				close_reason: "tp",
				opening_stop_loss: "1.05",
				[BROKER_RECORD_COLUMN]: "7:2",
			}),
		]);
	});

	it("reads a short position from a buy deal that closes it", () => {
		const { trades } = build([
			open("1", "0.1", { direction: "sell" }),
			close("2", "0.1", { direction: "buy" }),
		]);
		expect(trades[0].type).toBe("sell");
	});

	it("splits charges over partial closes and keeps the exact total", () => {
		const { trades } = build([
			open("1", "0.3", { commission: "1" }),
			deal("2", "swap_fee", { profit: "-0.5" }),
			close("3", "0.1", { commission: "0.1" }),
			close("4", "0.1"),
			close("5", "0.1"),
		]);

		expect(trades.map((row) => row.commission)).toEqual([
			"-0.43",
			"-0.34",
			"-0.33",
		]);
		const swaps = trades.map((row) => Number(row.swap));
		expect(swaps.reduce((a, b) => a + b)).toBeCloseTo(-0.5, 10);
	});

	it("charges a swap only to the closes after it", () => {
		const { trades } = build([
			open("1", "0.2"),
			close("2", "0.1"),
			deal("3", "swap_fee", { profit: "-0.4" }),
			close("4", "0.1"),
		]);
		expect(trades.map((row) => row.swap)).toEqual(["0", "-0.4"]);
	});

	it("books a swap that Exness recorded after its close was synced, exactly once", () => {
		const late = deal("2", "swap_fee", { profit: "-0.4", storedAt: 1 });
		const before = [open("1", "0.2"), late, close("3", "0.1")];

		const first = build(before, [position("0.1")]);
		expect(first.trades[0].swap).toBe("0");
		expect(first.adjustments.map((row) => row.Adjustment)).toEqual(["-0.4"]);
		expect(first.openCharges).toBe("0");

		const final = build([...before, close("4", "0.1", { storedAt: 2 })]);
		expect(final.trades.map((row) => row.swap)).toEqual(["0", "0"]);
	});

	it("keeps the open rest of a position as one open trade with its charges aside", () => {
		const { trades, openCharges } = build(
			[
				open("1", "0.2", { commission: "2" }),
				close("2", "0.1"),
				deal("3", "swap_fee", { profit: "-0.4" }),
			],
			[position("0.1")],
		);

		expect(trades).toHaveLength(2);
		expect(trades[1]).toMatchObject({
			lots: "0.1",
			closing_time_utc: "",
			[BROKER_RECORD_COLUMN]: "7:position:500:0.1",
		});
		expect(openCharges).toBe("-1.4");
	});

	it("uses the journal entry when the opening deal is too old for Exness", () => {
		const known = new Map([
			["500", { time: "2026-08-01T10:00:00.000Z", price: "1.05" }],
		]);
		const { trades } = build([close("2", "0.1")], [], known);
		expect(trades[0]).toMatchObject({
			opening_time_utc: "2026-08-01T10:00:00.000Z",
			opening_price: "1.05",
		});
	});

	it("leaves the entry blank when nobody knows it, so the row needs a review", () => {
		const { trades } = build([close("2", "0.1")]);
		expect(trades[0]).toMatchObject({
			opening_time_utc: "",
			opening_price: "",
		});
	});

	it("makes account entries from funding, fees and charges after the last close", () => {
		const { adjustments } = build([
			deal("1", "balance", { positionId: null, profit: "100" }),
			deal("2", "balance", { positionId: null, profit: "-40" }),
			open("3", "0.1"),
			close("4", "0.1"),
			deal("5", "swap_fee", { profit: "-0.2" }),
			deal("6", "something_new", { positionId: null, profit: "3" }),
			deal("7", "balance", { positionId: null, profit: "0" }),
		]);

		expect(adjustments.map((row) => [row.Type, row.Adjustment])).toEqual([
			["Deposit", "100"],
			["Withdrawal", "-40"],
			["Swap fee", "-0.2"],
			["something_new", "3"],
		]);
	});
});
