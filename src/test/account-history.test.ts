import { drizzle } from "drizzle-orm/pg-proxy";
import { beforeEach, describe, expect, it, vi } from "vitest";

const queries = vi.hoisted(() => [] as string[]);
vi.mock("@/db", () => ({
	db: drizzle(async (sql) => {
		queries.push(sql);
		return { rows: [] };
	}),
}));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => "someone" }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const { loadAccountHistory, loadMatchingTrades } = await import(
	"@/db/account-history"
);
const { getAnalytics } = await import("@/server/getAnalytics");
const { getHomeTrades } = await import("@/server/homeActions");
const { getPerformanceInsights } = await import("@/server/getInsights");
const { getStrategyPerformance } = await import("@/server/strategyActions");

const HISTORY = [
	'"id"',
	'"portfolio_id"',
	'"execution_count"',
	'"symbol"',
	'"side"',
	'"status"',
	'"entry_date"',
	'"exit_date"',
	'"net_pnl"',
	'"initial_risk_amount"',
	`"initial_risk_snapshot"->>'accountCurrency'`,
	'"setup_id"',
	'"mistake"',
];

const columnsOf = (sql: string) =>
	sql.slice("select ".length, sql.indexOf(" from ")).split(", ");
const tradeReads = () => queries.filter((sql) => sql.includes('from "trades"'));

describe("the trades that the statistics read", () => {
	beforeEach(() => {
		queries.length = 0;
	});

	it("reads only the columns that a statistic uses", async () => {
		await loadAccountHistory("someone", 1);
		await loadMatchingTrades("someone", [{ portfolioId: 1, symbol: "AAPL" }]);
		expect(tradeReads().map(columnsOf)).toEqual([HISTORY, HISTORY]);
	});

	// Without a trade, no page asks for the notes of the trades that it lists.
	it.each([
		["getAnalytics", getAnalytics, [HISTORY]],
		["getHomeTrades", getHomeTrades, [HISTORY, ['"id"', '"notes"']]],
		["getPerformanceInsights", getPerformanceInsights, [HISTORY]],
	])("%s reads the history once", async (_, read, expected) => {
		await read({ data: { portfolioId: 1 } });
		expect(tradeReads().map(columnsOf)).toEqual(expected);
	});

	it("reads the plan checks of one strategy apart from the history", async () => {
		await getStrategyPerformance({ data: { portfolioId: 1, strategyId: 2 } });
		const reads = tradeReads().map(columnsOf);
		expect(reads).toContainEqual(HISTORY);
		expect(reads).toContainEqual(['"id"', '"playbook_check"']);
	});
});
