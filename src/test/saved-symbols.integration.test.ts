import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { SaveSymbolInput } from "@/lib/contract";
import { InstrumentKind, QuantityUnit } from "@/lib/instruments";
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
const ALICE_ACCOUNT = 1;
const contract: SaveSymbolInput = {
	symbol: "ibov26",
	market: InstrumentKind.Future,
	sizeUnit: QuantityUnit.Contracts,
	pointValue: "20",
	tickSize: "0.5",
	quoteCurrency: "usd",
};

describe.skipIf(!verifyUrl)("saved symbols on the seeded database", () => {
	let symbols: typeof import("@/server/savedSymbolActions");
	let trades: typeof import("@/server/tradeActions");
	let exports: typeof import("@/server/exportActions");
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
		symbols = await import("@/server/savedSymbolActions");
		trades = await import("@/server/tradeActions");
		exports = await import("@/server/exportActions");
	});

	afterEach(async () => {
		await db.delete(schema.savedSymbols);
		session.userId = "";
	});

	it("keeps one contract for each symbol of a user", async () => {
		session.userId = ALICE;
		const first = await symbols.saveSymbol({ data: contract });
		expect(first).toMatchObject({ symbol: "IBOV26", quoteCurrency: "USD" });
		const second = await symbols.saveSymbol({
			data: { ...contract, pointValue: "0.2", tickSize: "" },
		});
		expect(second).toEqual({ ...first, pointValue: "0.2", tickSize: null });
		expect(await symbols.getSavedSymbols()).toEqual([second]);
	});

	it("never shows, changes or removes the symbol of another user", async () => {
		session.userId = ALICE;
		const saved = await symbols.saveSymbol({ data: contract });
		session.userId = BOB;
		expect(await symbols.getSavedSymbols()).toEqual([]);
		await expect(
			symbols.deleteSavedSymbol({ data: { id: saved.id } }),
		).rejects.toThrow("Saved symbol not found.");
		const own = await symbols.saveSymbol({
			data: { ...contract, pointValue: "5" },
		});
		expect(own.id).not.toBe(saved.id);
		const archive = JSON.parse((await exports.exportArchive()).json);
		expect(archive.savedSymbols).toHaveLength(1);
		expect(archive.savedSymbols[0].id).toBe(own.id);
		session.userId = ALICE;
		expect(await symbols.getSavedSymbols()).toEqual([saved]);
	});

	it("exports in the order of the ids, not of the stored rows", async () => {
		session.userId = ALICE;
		const first = await symbols.saveSymbol({
			data: { ...contract, symbol: "mes" },
		});
		const second = await symbols.saveSymbol({ data: contract });
		const { inArray } = orm;
		const rows = await db
			.delete(schema.savedSymbols)
			.where(inArray(schema.savedSymbols.id, [first.id, second.id]))
			.returning();
		await db
			.insert(schema.savedSymbols)
			.values(rows.sort((a, b) => b.id - a.id));
		const archive = JSON.parse((await exports.exportArchive()).json);
		expect(archive.savedSymbols.map(({ id }: { id: number }) => id)).toEqual([
			first.id,
			second.id,
		]);
	});

	it("needs a session", async () => {
		await expect(symbols.getSavedSymbols()).rejects.toThrow("Unauthorized");
		await expect(symbols.saveSymbol({ data: contract })).rejects.toThrow(
			"Unauthorized",
		);
		await expect(
			symbols.deleteSavedSymbol({ data: { id: 1 } }),
		).rejects.toThrow("Unauthorized");
	});

	it("changes no saved trade when it changes or goes", async () => {
		session.userId = ALICE;
		const saved = await symbols.saveSymbol({ data: contract });
		const { id } = await trades.createTrade({
			data: {
				portfolioId: ALICE_ACCOUNT,
				symbol: "IBOV26",
				side: TradeSide.Long,
				entryDate: "2026-09-01T08:00:00Z",
				entryPrice: "100",
				quantity: "2",
				initialStopPrice: "90",
				market: contract.market,
				sizeUnit: contract.sizeUnit,
				pointValue: contract.pointValue,
				tickSize: contract.tickSize,
				confirmedUnitQuoteCurrency: "USD",
			},
		});
		const { eq } = orm;
		const read = async () => {
			const [row] = await db
				.select()
				.from(schema.trades)
				.where(eq(schema.trades.id, id));
			return row;
		};
		try {
			const before = await read();
			expect(before.initialRiskAmount).toBe("400");
			expect(before.initialRiskSnapshot).toMatchObject({
				instrumentKind: InstrumentKind.Future,
				quantityUnit: QuantityUnit.Contracts,
				contractSize: "20",
				tickSize: "0.5",
			});
			await symbols.saveSymbol({ data: { ...contract, pointValue: "1" } });
			expect(await read()).toEqual(before);
			await symbols.deleteSavedSymbol({ data: { id: saved.id } });
			expect(await read()).toEqual(before);
			await trades.updateTrade({
				data: { id, exitPrice: "110", exitDate: "2026-09-01T09:00:00Z" },
			});
			expect((await read()).netPnl).toBe("400.00");
		} finally {
			await db.delete(schema.trades).where(eq(schema.trades.id, id));
		}
	});
});
