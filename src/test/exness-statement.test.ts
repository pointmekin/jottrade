import { describe, expect, it } from "vitest";
import { moneyBeforeStatement, statementSchema } from "@/lib/exness-statement";
import {
	balanceRow,
	CLOSED_ROWS,
	orderRow,
	readStatement,
} from "./statement-fixture";

describe("an Exness account statement", () => {
	it("reads the account, the trades and the entries of all pages", () => {
		const statement = readStatement();
		expect(statementSchema.parse(statement)).toEqual(statement);
		expect(statement).toMatchObject({
			accountNumber: "12345678",
			currency: "USD",
			from: "2026-09-01",
			to: "2026-09-04",
			balance: "2196.97",
			openTrades: 1,
			cancelledOrders: 1,
		});
		expect(moneyBeforeStatement(statement)).toBe("0");
		expect(statement.trades).toMatchObject([
			{
				ticket: "500001",
				type: "buy",
				lots: "0.10",
				opening_time_utc: "2026-09-01 08:00:00",
				closing_time_utc: "2026-09-01 10:00:00",
				commission: "-0.7",
				swap: "-0.10",
				profit: "12.40",
				stop_loss: "1.09000",
				take_profit: "1.12000",
			},
			{ ticket: "500002", type: "sell", profit: "1234.50" },
		]);
		expect(statement.entries).toMatchObject([
			{ Type: "Deposit", Adjustment: "1000", Symbol: "" },
			{ Type: "Dividend", Adjustment: "0.87", Symbol: "US500" },
			{ Type: "Withdrawal", Adjustment: "-50", Symbol: "" },
		]);
	});

	it("does not guess if one price is the stop or the target", () => {
		expect(readStatement().trades[1]).toMatchObject({
			opening_price: "2500.000",
			stop_loss: "",
			take_profit: "",
		});
	});

	it("keeps a zero swap and a profit of three digits apart", () => {
		const statement = readStatement({
			closed: [
				orderRow({
					ticket: "1",
					opened: "2026-09-01 08:00:00",
					closed: "2026-09-01 10:00:00",
					costs: ["0", "0", "0"],
					profit: "123.45",
				}),
			],
			profitAndLoss: "123.45",
		});
		expect(statement.trades[0]).toMatchObject({ swap: "0", profit: "123.45" });
	});

	it("splits cells that the PDF reader joined", () => {
		const [deposit, trade] = CLOSED_ROWS;
		const statement = readStatement({
			closed: [
				[...deposit.slice(0, 2), deposit.slice(2, 4).join("")],
				[...trade.slice(0, 4), trade.slice(4).join(" ")],
			].map((row, index) => (index === 0 ? [...row, "1 000.00"] : row)),
			profitAndLoss: "11.60",
		});
		expect(statement.trades).toEqual([readStatement().trades[0]]);
		expect(statement.entries).toEqual([readStatement().entries[0]]);
	});

	it("reports the money from before the first day", () => {
		expect(
			moneyBeforeStatement(
				readStatement({ closed: CLOSED_ROWS.slice(1), balance: "2 196.97" }),
			),
		).toBe("1000");
	});

	it("leaves out credit, which is not a part of the balance", () => {
		const credit = balanceRow("9", "2026-09-03 09:00:00", "bonus", "30.00");
		credit[1] = "credit";
		const statement = readStatement({ closed: [...CLOSED_ROWS, credit] });
		expect(statement.entries).toHaveLength(3);
	});

	it("stops when the trades do not add up to the printed total", () => {
		expect(() => readStatement({ profitAndLoss: "1 246.11" })).toThrow(
			"The difference is -0.01 USD. Nothing was imported.",
		);
	});

	it("stops at a row that it cannot read", () => {
		const row = orderRow({
			ticket: "77",
			opened: "2026-09-01 08:00:00",
			closed: "unknown",
			profit: "1.00",
		});
		expect(() => readStatement({ closed: [row] })).toThrow(
			"JotTrade cannot read the record 77.",
		);
	});

	it("refuses another PDF", () => {
		expect(() => readStatement({ title: "Invoice" })).toThrow(
			"This PDF is not an Exness account statement.",
		);
	});
});
