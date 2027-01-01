import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { tradeConditions } from "@/db/trade-filter";
import { buildArchive } from "@/lib/archive";
import { exportTradesCsv } from "@/server/exportActions";

const mocks = vi.hoisted(() => ({
	user: "user-a",
	requireOwnedPortfolio: vi.fn(),
	tradeWhere: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => mocks.user }));
vi.mock("@/db/portfolios", () => ({
	requireOwnedPortfolio: mocks.requireOwnedPortfolio,
}));
vi.mock("@/db/journal-archive", () => ({ loadArchiveTables: vi.fn() }));
vi.mock("@/db", () => ({
	db: {
		select: () => ({
			from: () => ({
				where: (condition: unknown) => {
					mocks.tradeWhere(condition);
					return Object.assign(Promise.resolve([]), {
						orderBy: async () => [],
					});
				},
			}),
		}),
	},
}));

const sqlOf = (condition: Parameters<PgDialect["sqlToQuery"]>[0]) =>
	new PgDialect().sqlToQuery(condition);

describe("trade export query", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.user = "user-a";
	});

	it("always scopes by user and account", () => {
		const condition = tradeConditions("user-a", { portfolioId: 7 });
		const { sql, params } = sqlOf(condition as never);
		expect(sql).toContain('"user_id"');
		expect(sql).toContain('"portfolio_id"');
		expect(params).toEqual(["user-a", 7]);
	});

	it("applies the same filters as the journal table", () => {
		const { sql, params } = sqlOf(
			tradeConditions("user-a", {
				portfolioId: 7,
				symbol: "EUR",
				status: "CLOSED",
				dateFrom: "2026-10-01T00:00:00.000Z",
			}) as never,
		);
		expect(sql).toContain("like");
		expect(params).toContain("%EUR%");
		expect(params).toContain("CLOSED");
	});

	it("filters by any of the tags by default", () => {
		const { sql, params } = sqlOf(
			tradeConditions("user-a", { portfolioId: 7, tagIds: [3, 4, 3] }) as never,
		);
		expect(sql).toContain('EXISTS (SELECT 1 FROM "trade_tags"');
		expect(sql).not.toContain("count(*)");
		expect(params).toEqual(["user-a", 7, 3, 4]);
	});

	it("filters by every tag when the match is all", () => {
		const { sql, params } = sqlOf(
			tradeConditions("user-a", {
				portfolioId: 7,
				tagIds: [3, 4],
				tagMatch: "all",
			}) as never,
		);
		expect(sql).toContain("count(*)");
		expect(params).toEqual(["user-a", 7, 3, 4, 2]);
	});

	it("does not query trades when the account belongs to another user", async () => {
		mocks.requireOwnedPortfolio.mockRejectedValue(
			new Error("Account not found."),
		);
		await expect(
			exportTradesCsv({ data: { portfolioId: 99 } } as never),
		).rejects.toThrow("Account not found.");
		expect(mocks.requireOwnedPortfolio).toHaveBeenCalledWith("user-a", 99);
		expect(mocks.tradeWhere).not.toHaveBeenCalled();
	});

	it("filters the export query by the session user", async () => {
		mocks.requireOwnedPortfolio.mockResolvedValue({
			id: 7,
			name: "Main",
			currency: "USD",
		});
		const result = await exportTradesCsv({ data: { portfolioId: 7 } } as never);
		expect(result.rowCount).toBe(0);
		expect(sqlOf(mocks.tradeWhere.mock.calls[0][0]).params).toEqual([
			"user-a",
			7,
		]);
	});
});

describe("buildArchive", () => {
	it("lists attachments by trade and reports counts and version", () => {
		const archive = buildArchive(
			{
				accounts: [{ id: 1 }],
				trades: [
					{ id: 5, screenshots: ["https://x/a.png", "https://x/b.png"] },
					{ id: 6, screenshots: null },
				],
				cashFlows: [],
				propEntries: [{ id: 8, kind: "PAYOUT" }],
				strategies: [],
				reviews: [],
				reviewSourceTrades: [],
				reviewSourceCashFlows: [],
				tags: [{ id: 3, name: "FOMO" }],
				tradeTags: [{ tradeId: 5, tagId: 3 }],
				savedViews: [{ id: 2, name: "Feb SPY" }],
				savedSymbols: [{ id: 4, symbol: "AAPL" }],
				tradingSessions: [{ key: "LONDON" }],
				tradeTemplates: [{ id: 7, name: "Gold open" }],
				tradeTemplateDefaults: [{ portfolioId: 1, templateId: 7 }],
				importFormats: [{ id: 5, name: "Broker" }],
				riskRuleVersions: [{ id: 4, version: 1 }],
				tradeExecutions: [{ id: 6, tradeId: 5 }],
			},
			new Date("2026-10-08T00:00:00Z"),
		);
		expect(archive.schemaVersion).toBe(1);
		expect(archive.exportedAt).toBe("2026-10-08T00:00:00.000Z");
		expect(archive.counts).toMatchObject({
			accounts: 1,
			trades: 2,
			tags: 1,
			propEntries: 1,
			savedViews: 1,
			savedSymbols: 1,
			tradingSessions: 1,
			tradeTemplates: 1,
			importFormats: 1,
			riskRuleVersions: 1,
			tradeExecutions: 1,
			attachments: 2,
		});
		expect(archive.propEntries).toEqual([{ id: 8, kind: "PAYOUT" }]);
		expect(archive.savedSymbols).toEqual([{ id: 4, symbol: "AAPL" }]);
		expect(archive.tradingSessions).toEqual([{ key: "LONDON" }]);
		expect(archive.tradeTemplates).toEqual([{ id: 7, name: "Gold open" }]);
		expect(archive.tradeTemplateDefaults).toEqual([
			{ portfolioId: 1, templateId: 7 },
		]);
		expect(archive.importFormats).toEqual([{ id: 5, name: "Broker" }]);
		expect(archive.tradeTags).toEqual([{ tradeId: 5, tagId: 3 }]);
		expect(archive.attachments[1]).toEqual({
			tradeId: 5,
			url: "https://x/b.png",
		});
	});
});
