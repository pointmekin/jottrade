import { describe, expect, it } from "vitest";
import {
	type BinanceDeal,
	BinanceDealType,
	type BinancePosition,
} from "@/lib/binance-ledger";
import { startingDeals } from "@/lib/binance-positions";
import { buildBinanceRows } from "@/lib/binance-rows";
import { BROKER_RECORD_COLUMN, type StoredDeal } from "@/lib/broker-ledger";

const HOUR_MS = 60 * 60 * 1000;
const START = Date.parse("2026-10-01T00:00:00.000Z");
const NOW = START + 100 * HOUR_MS;
const at = (hour: number) => new Date(START + hour * HOUR_MS).toISOString();

type Deal = StoredDeal<BinanceDeal>;
const deal = (dealId: string, hour: number, values: Partial<Deal>): Deal => ({
	dealId,
	type: BinanceDealType.Fill,
	positionId: "BTCUSDT",
	symbol: "BTCUSDT",
	time: at(hour),
	direction: null,
	volume: null,
	price: null,
	profit: "0",
	commission: null,
	stopLoss: null,
	takeProfit: null,
	closeReason: null,
	positionSide: null,
	tradeId: null,
	isOutsideBalance: false,
	storedAt: 0,
	isProcessed: false,
	...values,
});
/** A trade; a positive quantity buys. */
const fill = (
	id: number,
	hour: number,
	quantity: number,
	price: number,
	values: Partial<Deal> = {},
) =>
	deal(`fill:BTCUSDT:${id}`, hour, {
		direction: quantity > 0 ? "buy" : "sell",
		volume: String(Math.abs(quantity)),
		price: String(price),
		positionSide: "BOTH",
		tradeId: String(id),
		...values,
	});
const income = (
	type: string,
	hour: number,
	profit: string,
	tradeId: number | null = null,
	values: Partial<Deal> = {},
) =>
	deal(`${type}:${tradeId ?? hour}`, hour, {
		type,
		profit,
		tradeId: tradeId === null ? null : String(tradeId),
		...values,
	});
const pnl = (id: number, hour: number, profit: string) =>
	income(BinanceDealType.RealizedPnl, hour, profit, id);
const fee = (id: number, hour: number, profit: string) =>
	income(BinanceDealType.Commission, hour, profit, id);
const position = (
	amount: string,
	values: Partial<BinancePosition> = {},
): BinancePosition => ({
	symbol: "BTCUSDT",
	positionSide: "BOTH",
	amount,
	entryPrice: "100",
	...values,
});
const build = (
	deals: Deal[],
	positions: BinancePosition[] = [],
	knownEntries = new Map(),
) =>
	buildBinanceRows({
		accountId: "Alias",
		deals,
		positions,
		knownEntries,
		now: NOW,
	});

describe("rows from Binance records", () => {
	it("makes one trade from every fill of a position, with average prices", () => {
		const { trades, adjustments, openCharges } = build([
			fill(4, 4, -3, 130, { profit: "75" }),
			fill(1, 1, 2, 100),
			fill(2, 2, 2, 110),
			fill(3, 3, -1, 120, { profit: "15" }),
			fee(1, 1, "-0.2"),
			fee(4, 4, "-0.3"),
			pnl(3, 3, "15"),
			pnl(4, 4, "75"),
			income(BinanceDealType.FundingFee, 2.5, "-1.5"),
		]);

		expect(trades).toEqual([
			expect.objectContaining({
				ticket: "BTCUSDT-1",
				type: "buy",
				lots: "4",
				opening_time_utc: at(1),
				opening_price: "105",
				closing_time_utc: at(4),
				closing_price: "127.5",
				profit: "90",
				commission: "-0.5",
				swap: "-1.5",
				[BROKER_RECORD_COLUMN]: "Alias:fill:BTCUSDT:4",
			}),
		]);
		expect(adjustments).toEqual([]);
		expect(openCharges).toBe("0");
	});

	it("shows an open position as Binance reports it and keeps its money out of the journal", () => {
		const { trades, openCharges } = build(
			[
				fill(1, 1, -2, 100),
				fill(2, 2, 1, 90, { profit: "10" }),
				fee(1, 1, "-0.2"),
				pnl(2, 2, "10"),
			],
			[position("-1")],
		);
		expect(trades).toEqual([
			expect.objectContaining({
				ticket: "BTCUSDT-1",
				type: "sell",
				lots: "1",
				opening_price: "100",
				closing_time_utc: "",
				[BROKER_RECORD_COLUMN]: "Alias:open:fill:BTCUSDT:2",
			}),
		]);
		expect(openCharges).toBe("9.8");
	});

	it("splits a trade that reverses a position, and its fee by quantity", () => {
		const { trades, openCharges } = build(
			[
				fill(1, 1, 1, 100),
				fill(2, 2, -4, 110, { profit: "10" }),
				pnl(2, 2, "10"),
				fee(2, 2, "-0.4"),
			],
			[position("-3", { entryPrice: "110" })],
		);
		expect(trades).toEqual([
			expect.objectContaining({
				ticket: "BTCUSDT-1",
				lots: "1",
				profit: "10",
				commission: "-0.1",
			}),
			expect.objectContaining({ ticket: "BTCUSDT-2", type: "sell", lots: "3" }),
		]);
		expect(openCharges).toBe("-0.3");
	});

	it("keeps the two sides of a hedge apart and books their funding to the account", () => {
		const long = { positionSide: "LONG" };
		const short = { positionSide: "SHORT" };
		const { trades, adjustments } = build(
			[
				fill(1, 1, 2, 100, long),
				fill(2, 1, -1, 101, short),
				income(BinanceDealType.FundingFee, 2, "-0.7"),
			],
			[position("2", long), position("-1", { ...short, entryPrice: "101" })],
		);
		expect(trades.map((row) => [row.ticket, row.type])).toEqual([
			["BTCUSDT-1", "buy"],
			["BTCUSDT-2", "sell"],
		]);
		expect(adjustments).toEqual([
			expect.objectContaining({ Type: "Funding fee", Adjustment: "-0.7" }),
		]);
	});

	it("labels transfers as funding and names other records", () => {
		const account = { symbol: null, positionId: null };
		const { adjustments } = build([
			income("TRANSFER", 1, "500", null, account),
			income("TRANSFER", 2, "-100", null, account),
			income("WELCOME_BONUS", 3, "5", null, account),
			income("INSURANCE_CLEAR", 4, "-3"),
		]);
		expect(adjustments.map((row) => row.Type)).toEqual([
			"Deposit",
			"Withdrawal",
			"Welcome bonus",
			"Liquidation fee",
		]);
	});

	it("books a charge that arrives after its trade was synced, exactly once", () => {
		const done = { isProcessed: true };
		const closed = [
			fill(1, 1, 1, 100, done),
			fill(2, 3, -1, 110, { profit: "10", ...done }),
			{ ...pnl(2, 3, "10"), ...done },
		];
		const { adjustments } = build([
			...closed,
			income(BinanceDealType.FundingFee, 2, "-0.4"),
		]);
		expect(adjustments).toEqual([
			expect.objectContaining({ Type: "Funding fee", Adjustment: "-0.4" }),
		]);
	});
});

describe("positions that are older than the ledger", () => {
	const startTicket = (symbol: string, positionSide: string) =>
		`start:3:${symbol}:${positionSide}`;
	const deals = [fill(9, 5, -2, 120, { profit: "40" }), pnl(9, 5, "40")];
	const starts = startingDeals(deals, [], at(0), startTicket).map((start) => ({
		...start,
		storedAt: 0,
		isProcessed: false,
	}));

	it("finds the starting size, and the entry price from the profit", () => {
		expect(starts).toEqual([
			expect.objectContaining({
				dealId: "start:3:BTCUSDT:BOTH",
				volume: "2",
			}),
		]);
		expect(build([...starts, ...deals]).trades).toEqual([
			expect.objectContaining({
				type: "buy",
				lots: "2",
				opening_price: "100",
				// The user enters the time in a review.
				opening_time_utc: "",
			}),
		]);
	});

	it("uses the entry time that the user entered before", () => {
		const known = new Map([
			[
				"start:3:BTCUSDT:BOTH",
				{ time: "2026-05-01T00:00:00.000Z", price: "1" },
			],
		]);
		expect(build([...starts, ...deals], [], known).trades[0]).toMatchObject({
			opening_time_utc: "2026-05-01T00:00:00.000Z",
		});
	});

	it("does not make a start when the trades explain the position", () => {
		expect(
			startingDeals([fill(1, 1, 2, 100)], [position("2")], at(0), startTicket),
		).toEqual([]);
	});
});

describe("records that Binance reports a little apart", () => {
	it("waits for the profit of a close, and then imports it", () => {
		const deals = [
			fill(1, 99, 1, 100),
			fill(2, 99.95, -1, 110, { profit: "10" }),
			fee(2, 99.95, "-0.1"),
		];
		const early = build(deals);
		expect(early).toMatchObject({
			trades: [],
			adjustments: [],
			openCharges: "-0.1",
			unexplained: [],
		});
		expect(early.heldDealIds).toHaveLength(3);
		expect(build([...deals, pnl(2, 99.95, "10")]).trades).toEqual([
			expect.objectContaining({ profit: "10", commission: "-0.1" }),
		]);
	});

	it("does not import a symbol whose trades and position differ, and says so when it stays", () => {
		const recent = build([fill(1, 99.95, 1, 100)], [position("2")]);
		expect(recent).toMatchObject({ trades: [], unexplained: [] });
		const old = build([fill(1, 1, 1, 100)], [position("2")]);
		expect(old).toMatchObject({ trades: [], unexplained: ["BTCUSDT"] });
	});

	it("names the open trade of each side of a hedge, for its price", () => {
		const long = { positionSide: "LONG" };
		const short = { positionSide: "SHORT" };
		const deals = [fill(1, 1, 1, 100, long), fill(2, 2, -3, 110, short)];
		const { openTickets } = build(deals, [
			position("1", long),
			position("-3", short),
		]);
		expect([...openTickets]).toEqual([
			["BTCUSDT:LONG", "BTCUSDT-1"],
			["BTCUSDT:SHORT", "BTCUSDT-2"],
		]);
		// The size at Binance is not the size in the journal, so its result does not fit the trade.
		const other = build(deals, [position("2", long), position("-3", short)]);
		expect(other.openTickets.size).toBe(0);
	});
});
