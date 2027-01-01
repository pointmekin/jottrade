import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { TradeSide } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

// `npm run verify` runs this file on its disposable, seeded database.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const BOB = "seed-bob";
const ACCOUNT = 1;
const OTHER_ACCOUNT = 2;
const values = { symbol: "XAUUSD", side: TradeSide.Long, quantity: "0.1" };
const input = { name: "Gold", values, portfolioId: ACCOUNT, isDefault: false };

describe.skipIf(!verifyUrl)("templates on the seeded database", () => {
	let templates: typeof import("@/server/tradeTemplateActions");
	let trades: typeof import("@/server/tradeActions");
	let sample: typeof import("@/server/sampleAccountActions");
	let exports: typeof import("@/server/exportActions");
	let tags: typeof import("@/server/tagActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error(
				"These tests need a disposable jottrade_test_* database.",
			);
		expect(process.env.DATABASE_URL).toBe(verifyUrl);
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		templates = await import("@/server/tradeTemplateActions");
		trades = await import("@/server/tradeActions");
		sample = await import("@/server/sampleAccountActions");
		exports = await import("@/server/exportActions");
		tags = await import("@/server/tagActions");
	});

	afterEach(async () => {
		if (session.userId) await sample.removeSampleAccount();
		await db.delete(schema.tradeTemplates);
		session.userId = "";
	});

	const archive = async () => JSON.parse((await exports.exportArchive()).json);

	it("saves, renames and deletes a template, and has one default for an account", async () => {
		session.userId = ALICE;
		const gold = await templates.createTradeTemplate({
			data: { ...input, isDefault: true },
		});
		const euro = await templates.createTradeTemplate({
			data: { ...input, name: "Euro", isDefault: true },
		});
		await templates.setAccountTemplate({
			data: { portfolioId: OTHER_ACCOUNT, templateId: euro.id },
		});
		await expect(
			templates.createTradeTemplate({ data: { ...input, name: "GOLD" } }),
		).rejects.toThrow("already exists");
		await expect(
			templates.renameTradeTemplate({ data: { id: gold.id, name: "euro" } }),
		).rejects.toThrow("already exists");
		await templates.renameTradeTemplate({
			data: { id: gold.id, name: "Gold at the open" },
		});
		expect(await templates.getTradeTemplates()).toEqual([
			{
				id: euro.id,
				name: "Euro",
				values,
				sampleAccountId: null,
				defaultAccountIds: [ACCOUNT, OTHER_ACCOUNT],
			},
			{
				id: gold.id,
				name: "Gold at the open",
				values,
				sampleAccountId: null,
				defaultAccountIds: [],
			},
		]);
		const saved = await archive();
		expect(saved.counts.tradeTemplates).toBe(2);
		expect(saved.tradeTemplates[0]).toMatchObject({ values });
		expect(saved.tradeTemplateDefaults).toHaveLength(2);
		await templates.setAccountTemplate({
			data: { portfolioId: OTHER_ACCOUNT, templateId: null },
		});
		await templates.deleteTradeTemplate({ data: { id: euro.id } });
		expect((await archive()).tradeTemplateDefaults).toEqual([]);
	});

	it("is private to the user", async () => {
		session.userId = ALICE;
		const { id } = await templates.createTradeTemplate({ data: input });
		session.userId = BOB;
		expect(await templates.getTradeTemplates()).toEqual([]);
		expect((await archive()).tradeTemplates).toEqual([]);
		await expect(
			templates.renameTradeTemplate({ data: { id, name: "Mine" } }),
		).rejects.toThrow("Template not found.");
		await expect(
			templates.deleteTradeTemplate({ data: { id } }),
		).rejects.toThrow("Template not found.");
		await expect(
			templates.setAccountTemplate({
				data: { portfolioId: ACCOUNT, templateId: id },
			}),
		).rejects.toThrow("Account not found.");
		await expect(
			templates.createTradeTemplate({ data: input }),
		).rejects.toThrow("Account not found.");
		const [own] = await db
			.select({ id: schema.portfolios.id })
			.from(schema.portfolios)
			.where(orm.eq(schema.portfolios.userId, BOB));
		await expect(
			templates.setAccountTemplate({
				data: { portfolioId: own.id, templateId: id },
			}),
		).rejects.toThrow("Template not found.");
		session.userId = "";
		await expect(templates.getTradeTemplates()).rejects.toThrow("Unauthorized");
		session.userId = ALICE;
	});

	it("keeps the templates of the sample account in it, and removes them with it", async () => {
		session.userId = ALICE;
		const { accountId } = await sample.openSampleAccount({
			data: { timeZone: "UTC" },
		});
		const own = await templates.createTradeTemplate({ data: input });
		// The same name is free, because the two are never in one list.
		const invented = await templates.createTradeTemplate({
			data: { ...input, portfolioId: accountId, isDefault: true },
		});
		for (const [portfolioId, templateId] of [
			[ACCOUNT, invented.id],
			[accountId, own.id],
		])
			await expect(
				templates.setAccountTemplate({ data: { portfolioId, templateId } }),
			).rejects.toThrow("Template not found.");
		const saved = await archive();
		expect(saved.tradeTemplates.map(({ id }: { id: number }) => id)).toEqual([
			own.id,
		]);
		expect(saved.tradeTemplateDefaults).toEqual([]);
		expect(JSON.stringify(saved)).not.toMatch(/sampleAccountId/);
		await sample.removeSampleAccount();
		expect((await templates.getTradeTemplates()).map(({ id }) => id)).toEqual([
			own.id,
		]);
		const { tradeTemplateDefaults: defaults } = schema;
		expect(
			await db
				.select()
				.from(defaults)
				.where(orm.eq(defaults.portfolioId, accountId)),
		).toEqual([]);
	});

	it("links the tags with the trade one time, and only tags of the user", async () => {
		session.userId = BOB;
		const [foreign] = await tags.getTags();
		session.userId = ALICE;
		const [first, second] = await tags.getTags();
		const data = {
			portfolioId: ACCOUNT,
			...values,
			entryPrice: "4000",
			entryDate: "2026-09-01T08:00:00Z",
			clientDraftId: crypto.randomUUID(),
			tagIds: [first.id, second.id, foreign.id, 999_999],
		};
		const { eq } = orm;
		const linked = async (id: number) =>
			(
				await db
					.select({ tagId: schema.tradeTags.tagId })
					.from(schema.tradeTags)
					.where(eq(schema.tradeTags.tradeId, id))
			)
				.map(({ tagId }) => tagId)
				.sort((a, b) => a - b);
		const both = await Promise.all([
			trades.createTrade({ data }),
			trades.createTrade({ data }),
		]);
		const [{ id }] = both;
		try {
			expect(both.map((result) => result.id)).toEqual([id, id]);
			expect(both.map(({ duplicate }) => duplicate).sort()).toEqual([
				false,
				true,
			]);
			expect(await linked(id)).toEqual(
				[first.id, second.id].sort((a, b) => a - b),
			);
			// A retry after the trader took a tag off does not bring it back.
			await db
				.delete(schema.tradeTags)
				.where(
					orm.and(
						eq(schema.tradeTags.tradeId, id),
						eq(schema.tradeTags.tagId, first.id),
					),
				);
			await trades.createTrade({ data });
			expect(await linked(id)).toEqual([second.id]);
		} finally {
			await db.delete(schema.trades).where(eq(schema.trades.id, id));
		}
	});
});
