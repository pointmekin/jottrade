import { describe, expect, it } from "vitest";
import { contractDefaults, contractPatch, findFuture } from "@/lib/futures";
import { toOpenRisk } from "@/lib/open-risk";
import { calculateManualPnl } from "@/lib/pnl-context";
import { ExecutionKind, replayPosition } from "@/lib/position";
import { TradeSide } from "@/lib/trade";
import { calculateInitialRisk } from "@/lib/trade-risk";
import {
	isPointValueChanged,
	manualPnlForUpdate,
	type StoredTrade,
	savedPointValue,
	savedUnitQuote,
} from "@/lib/trade-update";

const plan = {
	symbol: "ESZ6",
	side: TradeSide.Long,
	entryPrice: "6800",
	quantity: "2",
	entryDate: "2026-10-01T10:00:00Z",
	initialStopPrice: "6790",
	accountCurrency: "USD",
	...contractDefaults("ESZ6"),
};
const exit = { exitPrice: "6818", exitDate: "2026-10-01T12:00:00Z" };
const openTrade = (over: Partial<StoredTrade> = {}) =>
	({
		id: 1,
		symbol: plan.symbol,
		side: plan.side,
		entryPrice: plan.entryPrice,
		quantity: plan.quantity,
		entryDate: new Date(plan.entryDate),
		importHash: null,
		initialStopPrice: plan.initialStopPrice,
		initialRiskSnapshot: calculateInitialRisk(plan).initialRiskSnapshot,
		...over,
	}) as StoredTrade;

describe("findFuture", () => {
	it.each([
		["ES", "ES", "50"],
		["/ES", "ES", "50"],
		["ES1!", "ES", "50"],
		["CME_MINI:ES1!", "ES", "50"],
		["esz6", "ES", "50"],
		["ESZ2026", "ES", "50"],
		["ES 12-26", "ES", "50"],
		["M2K", "M2K", "5"],
		["MNQH7", "MNQ", "2"],
		["MYM", "MYM", "0.5"],
		["6EZ6", "6E", "125000"],
		["SIH7", "SI", "5000"],
	])("reads %s", (symbol, root, pointValue) => {
		expect(findFuture(symbol)).toEqual({ root, pointValue, isCertain: true });
	});

	it.each(["AAPL", "ESTC", "EURUSD", "", "ZZ", "CLF"])(
		"ignores %s",
		(symbol) => {
			expect(findFuture(symbol)).toBeNull();
		},
	);

	it("does not fill the value of a symbol that is more likely a stock", () => {
		expect(contractDefaults("ZM").pointValue).toBe("");
		expect(contractDefaults("ZMZ6").pointValue).toBe("100");
	});
});

describe("contractPatch", () => {
	it("fills and clears its own values while the symbol is typed", () => {
		const blank = contractDefaults("");
		const filled = contractPatch(blank, "E", "ES");
		expect(filled).toEqual({
			pointValue: "50",
			confirmedUnitQuoteCurrency: "USD",
		});
		expect(contractPatch(filled, "ES", "EST")).toEqual(blank);
	});

	it("keeps a value that the trader typed", () => {
		const typed = { pointValue: "1", confirmedUnitQuoteCurrency: "USD" };
		expect(contractPatch(typed, "ES", "ESZ6")).toEqual({});
		expect(contractPatch(typed, "ES", "NQ")).toEqual({});
	});
});

describe("futures money", () => {
	it("counts an ES point as 50 dollars for each contract", () => {
		const pnl = calculateManualPnl({ ...plan, ...exit, fees: "5" });
		expect(pnl.netPnl).toBe("1795.00");
		expect(pnl.pnlCalculationSnapshot.contractSize).toBe("50");
		expect(Number(calculateInitialRisk(plan).initialRiskAmount)).toBe(1000);
	});

	it("uses the value 1 for the stock with the same symbol", () => {
		const stock = { ...plan, ...exit, symbol: "ES", pointValue: "1" };
		expect(calculateManualPnl(stock).netPnl).toBe("36.00");
	});

	it("never changes the contract of a currency pair, gold or a USDT pair", () => {
		for (const symbol of ["EURUSD", "XAUUSD", "BTCUSDT"]) {
			const known = { ...plan, ...exit, symbol, pointValue: undefined };
			expect(calculateManualPnl({ ...known, pointValue: "50" }).netPnl).toBe(
				calculateManualPnl(known).netPnl,
			);
		}
	});

	it("keeps the point value when an open trade closes", () => {
		const trade = openTrade();
		expect(savedPointValue(trade)).toBe("50");
		expect(savedUnitQuote(trade)).toBe("USD");
		expect(manualPnlForUpdate(trade, exit, "USD")).toMatchObject({
			netPnl: "1800.00",
		});
	});

	it("asks for the exit rate when an account in euros closes a future", () => {
		expect(() => manualPnlForUpdate(openTrade(), exit, "EUR")).toThrow(
			"exit FX rate from USD to EUR",
		);
	});

	it("uses the point value for partial exits and for the open risk", () => {
		const at = new Date(plan.entryDate);
		const replay = replayPosition(
			plan.side,
			[
				{
					kind: ExecutionKind.Entry,
					executedAt: at,
					price: "6800",
					quantity: "2",
				},
				{
					kind: ExecutionKind.Exit,
					executedAt: at,
					price: "6810",
					quantity: "1",
				},
			],
			plan,
		);
		expect(replay.ok && replay.steps[1].realizedPnl).toBe(500);
		const stored = {
			...openTrade(),
			closedQuantity: "1",
			managementStopPrice: "6795",
			initialStopPrice: "6790",
		} as Parameters<typeof toOpenRisk>[0];
		expect(toOpenRisk(stored, "USD").risk).toBe(250);
	});

	it("keeps an old result until the trader corrects the point value", () => {
		const old = { ...plan, pointValue: "", confirmedUnitQuoteCurrency: "" };
		const pnl = calculateManualPnl({ ...old, ...exit });
		const trade = openTrade({
			initialRiskSnapshot: calculateInitialRisk(old).initialRiskSnapshot,
			pnlCalculationSnapshot: pnl.pnlCalculationSnapshot,
			exitPrice: exit.exitPrice,
			exitDate: new Date(exit.exitDate),
			netPnl: pnl.netPnl,
		});
		expect(manualPnlForUpdate(trade, { fees: "6" }, "USD")).toMatchObject({
			netPnl: "30.00",
		});
		expect(isPointValueChanged(trade, "")).toBe(false);
		expect(
			manualPnlForUpdate(trade, { pointValue: "50" }, "USD"),
		).toMatchObject({ netPnl: "1800.00" });
	});
});
