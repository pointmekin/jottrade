import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { EMPTY_REVIEW_FIELDS, ReviewKind } from "@/lib/review";
import { TradeConfidence, TradeSide } from "@/lib/trade";
import { BulkTradeAction } from "@/lib/trade-tag";
import { type BinFixture, openBinFixture } from "./trade-bin-fixture";

// Runs in `npm run verify` on the seeded database.
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const DAY = "2026-09-01";

describe.skipIf(!process.env.VERIFY_DATABASE_URL)("the bin of trades", () => {
	let fixture: BinFixture;
	let reviews: typeof import("@/server/reviewActions");
	let strategies: typeof import("@/server/strategyActions");
	let accounts: typeof import("@/server/portfolioActions");

	beforeAll(async () => {
		fixture = await openBinFixture(session);
		reviews = await import("@/server/reviewActions");
		strategies = await import("@/server/strategyActions");
		accounts = await import("@/server/portfolioActions");
	});
	afterAll(() => fixture.close());

	const saveReview = (portfolioId: number) =>
		reviews.saveReviewPeriod({
			data: {
				portfolioId,
				kind: ReviewKind.Daily,
				start: DAY,
				expectedRevision: 0,
				complete: true,
				fields: EMPTY_REVIEW_FIELDS,
			},
		});

	it("accepts a second delete and a second restore, and changes nothing", async () => {
		const trade = await fixture.newTrade();
		await fixture.remove(trade.id);
		const first = await fixture.read(trade.id);
		expect(first?.deletedAt).toBeInstanceOf(Date);
		await fixture.remove(trade.id);
		expect(await fixture.read(trade.id)).toEqual(first);
		expect(await fixture.listed()).toEqual([trade.id]);

		await fixture.restore(trade.id);
		await fixture.restore(trade.id);
		expect(await fixture.read(trade.id)).toEqual(trade);
		expect(await fixture.listed()).toEqual([]);
	});

	it("gives another user no way to see, restore or remove the trade", async () => {
		const trade = await fixture.newTrade();
		const owner = session.userId;
		await fixture.remove(trade.id);
		const stored = await fixture.read(trade.id);

		await fixture.newUser();
		expect(await fixture.listed()).toEqual([]);
		await expect(fixture.restore(trade.id)).rejects.toThrow("deleted for good");
		await expect(fixture.removeForGood(trade.id)).rejects.toThrow(
			"not in Deleted trades",
		);
		await expect(fixture.remove(trade.id)).rejects.toThrow(
			"not in your journal",
		);
		expect(await fixture.read(trade.id)).toEqual(stored);

		session.userId = owner;
		expect(await fixture.listed()).toEqual([trade.id]);
	});

	it("needs a session", async () => {
		const trade = await fixture.newTrade();
		session.userId = "";
		await expect(fixture.listed()).rejects.toThrow("Unauthorized");
		await expect(fixture.restore(trade.id)).rejects.toThrow("Unauthorized");
		await expect(fixture.removeForGood(trade.id)).rejects.toThrow(
			"Unauthorized",
		);
	});

	it("refuses a trade of a saved review, a grouped position and its rows", async () => {
		const reviewed = await fixture.newTrade();
		await saveReview(reviewed.portfolioId);
		await expect(fixture.remove(reviewed.id)).rejects.toThrow(
			"part of a saved review",
		);

		const group = await fixture.newTrade();
		const leg = await fixture.newTrade(
			{ groupedIntoId: group.id },
			group.portfolioId,
		);
		await expect(fixture.remove(group.id)).rejects.toThrow(
			"This trade is a grouped position",
		);
		await expect(fixture.remove(leg.id)).rejects.toThrow(
			"part of a grouped position",
		);
		for (const { id } of [reviewed, group, leg])
			expect((await fixture.read(id))?.deletedAt).toBeNull();
	});

	it("never links a trade of the bin to a review that saves at the same moment", async () => {
		const { db, schema, orm } = fixture;
		for (let round = 0; round < 12; round += 1) {
			const trade = await fixture.newTrade();
			const [saved] = await Promise.allSettled([
				saveReview(trade.portfolioId),
				// Later in each round, so both orders happen.
				sleep(round * 4).then(() => fixture.remove(trade.id)),
			]);
			if (saved.status === "rejected")
				expect(String(saved.reason)).toContain("changed elsewhere");
			const links = await db.$count(
				schema.reviewSourceTrades,
				orm.eq(schema.reviewSourceTrades.tradeId, trade.id),
			);
			const isDeleted = Boolean((await fixture.read(trade.id))?.deletedAt);
			expect(links).toBe(isDeleted ? 0 : 1);
		}
	});

	it("refuses each change of a trade in the bin", async () => {
		const trade = await fixture.newTrade();
		await fixture.remove(trade.id);
		const stored = await fixture.read(trade.id);
		const { updateTrade } = await import("@/server/tradeActions");
		const { bulkEditTrades } = await import("@/server/tagActions");
		const positions = await import("@/server/positionActions");
		await expect(
			updateTrade({ data: { id: trade.id, notes: "Late note" } }),
		).rejects.toThrow("Trade not found");
		await expect(
			bulkEditTrades({
				data: {
					portfolioId: trade.portfolioId,
					tradeIds: [trade.id],
					change: {
						action: BulkTradeAction.SetConfidence,
						confidence: TradeConfidence.High,
					},
				},
			}),
		).rejects.toThrow("1 of 1 selected trades were deleted");
		await expect(
			positions.getPositionExecutions({ data: { tradeId: trade.id } }),
		).rejects.toThrow("not found");
		expect(await fixture.read(trade.id)).toEqual(stored);
	});

	it("restores without a strategy and a tag that were deleted in between", async () => {
		const { db, schema } = fixture;
		const userId = await fixture.newUser();
		const portfolioId = await fixture.newAccount();
		const [strategy] = await db
			.insert(schema.strategies)
			.values({ userId, name: "Breakout" })
			.returning();
		const [kept, dropped] = await db
			.insert(schema.tags)
			.values([
				{ userId, name: "Kept" },
				{ userId, name: "Dropped" },
			])
			.returning();
		const trade = await fixture.newTrade({ setupId: strategy.id }, portfolioId);
		await db
			.insert(schema.tradeTags)
			.values(
				[kept, dropped].map(({ id }) => ({ tradeId: trade.id, tagId: id })),
			);
		await fixture.remove(trade.id);

		await strategies.deleteStrategy({ data: { id: strategy.id } });
		const { deleteTag } = await import("@/server/tagActions");
		await deleteTag({ data: { id: dropped.id } });
		await fixture.restore(trade.id);

		expect(await fixture.read(trade.id)).toEqual({ ...trade, setupId: null });
		const { getTradeById } = await import("@/server/getTrades");
		const restored = await getTradeById({
			data: { portfolioId, id: trade.id },
		});
		expect(restored?.tags.map((tag) => tag.name)).toEqual(["Kept"]);
	});

	it("keeps the currency of the account while a trade can come back", async () => {
		const trade = await fixture.newTrade();
		const id = trade.portfolioId;
		await fixture.remove(trade.id);
		expect(await accounts.getCurrencyUse({ data: { id } })).toMatchObject({
			trades: 0,
			deletedTrades: 1,
		});
		await expect(
			accounts.updateAccount({ data: { id, currency: "EUR" } }),
		).rejects.toThrow("1 trade in Deleted trades");

		await fixture.removeForGood(trade.id);
		await accounts.updateAccount({ data: { id, currency: "EUR" } });
		expect((await accounts.getAccounts())[0].currency).toBe("EUR");
	});

	it("says where the trade is when its draft is sent again", async () => {
		await fixture.newUser();
		const portfolioId = await fixture.newAccount();
		const data = {
			portfolioId,
			symbol: "EURUSD",
			side: TradeSide.Long,
			entryDate: "2026-09-01T08:00:00Z",
			entryPrice: "1.1",
			quantity: "1",
			clientDraftId: randomUUID(),
		};
		const { id } = await fixture.createTrade({ data });
		await fixture.remove(id);
		await expect(fixture.createTrade({ data })).rejects.toThrow(
			"Restore it in Settings, Your data",
		);
		expect(await fixture.listed()).toEqual([id]);

		await fixture.restore(id);
		expect(await fixture.createTrade({ data })).toMatchObject({
			id,
			duplicate: true,
		});
	});

	it("empties the bin with its account and with its user", async () => {
		const { db, schema, orm } = fixture;
		const first = await fixture.newTrade();
		await fixture.remove(first.id);
		await accounts.deleteAccount({
			data: { id: first.portfolioId, confirmName: "Bin account" },
		});
		expect(await fixture.read(first.id)).toBeUndefined();

		const second = await fixture.newTrade();
		await fixture.remove(second.id);
		await db.delete(schema.user).where(orm.eq(schema.user.id, session.userId));
		expect(await fixture.read(second.id)).toBeUndefined();
	});
});
