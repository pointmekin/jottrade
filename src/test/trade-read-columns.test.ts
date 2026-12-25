import type { NeonQueryFunction } from "@neondatabase/serverless";
import { getTableColumns } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { trades } from "@/db/schema";
import { bulkEditTrades } from "@/db/trade-bulk-edit";
import { BulkTradeAction, type BulkTradeChange } from "@/lib/trade-tag";
import { exportTradesCsv } from "@/server/exportActions";

const transport = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/db", async () => {
	const { drizzle } = await import("drizzle-orm/neon-http");
	return {
		db: drizzle(transport as unknown as NeonQueryFunction<false, false>),
	};
});
vi.mock("@/db/portfolios", () => ({
	requireOwnedPortfolio: async (_userId: string, id: number) => ({
		id,
		name: "Main",
		currency: "USD",
	}),
}));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => "user-a" }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

/** The columns of the one query that reads trades. */
function tradeColumnsRead() {
	const reads = transport.query.mock.calls
		.map(([text]) => /^select (.*?) from "trades"/.exec(text)?.[1])
		.filter((columns) => columns !== undefined);
	expect(reads).toHaveLength(1);
	return [...reads[0].matchAll(/"(\w+)"/g)].map(([, column]) => column);
}

describe("the columns that a read of many trades selects", () => {
	beforeEach(() => {
		transport.query.mockReset().mockResolvedValue({ rows: [] });
	});

	it("leaves the JSON snapshots out of the CSV export", async () => {
		await exportTradesCsv({ data: { portfolioId: 7 } });
		const columns = tradeColumnsRead();
		expect(columns).toContain("notes");
		for (const { name } of [
			trades.initialRiskSnapshot,
			trades.pnlCalculationSnapshot,
			trades.riskCorrectionHistory,
			trades.ruleCheck,
			trades.playbookCheck,
		])
			expect(columns).not.toContain(name);
	});

	// No trade is found, so each edit stops after its ownership check.
	const edit = (change: BulkTradeChange) =>
		bulkEditTrades("user-a", { portfolioIds: [7], tradeIds: [1], change });

	it.each<BulkTradeChange>([
		{ action: BulkTradeAction.AddTags, tagIds: [1] },
		{ action: BulkTradeAction.RemoveTags, tagIds: [1] },
		{ action: BulkTradeAction.SetStrategy, setupId: 1 },
		{ action: BulkTradeAction.SetConfidence, confidence: null },
	])("reads only the id for $action", async (change) => {
		await expect(edit(change)).rejects.toThrow("1 of 1 selected trades");
		expect(tradeColumnsRead()).toEqual(["id"]);
	});

	it("reads the whole trade to mark it reviewed, because the fingerprint needs it", async () => {
		await expect(
			edit({ action: BulkTradeAction.MarkReviewed }),
		).rejects.toThrow("1 of 1 selected trades");
		expect(tradeColumnsRead()).toHaveLength(
			Object.keys(getTableColumns(trades)).length,
		);
	});
});
