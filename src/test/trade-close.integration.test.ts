import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TradeStatus } from "@/lib/trade";
import { CloseError } from "@/lib/trade-close";
import {
	type CurrencyFixture,
	currencyFixture,
	share,
} from "./account-currency-fixture";

const verifyUrl = process.env.VERIFY_DATABASE_URL;
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const BEFORE = "2026-10-01T09:59:00.000Z";

describe.skipIf(!verifyUrl)("the close of a saved trade", () => {
	let fixture: CurrencyFixture;
	let portfolioId: number;
	beforeAll(async () => {
		fixture = await currencyFixture(verifyUrl, session);
		portfolioId = await fixture.newAccount();
	});
	afterAll(() => fixture.cleanUp());

	it("stores no trade that closed before it opened or has no exit time", async () => {
		for (const exitDate of [BEFORE, undefined])
			await expect(fixture.log(portfolioId, { exitDate })).rejects.toThrow();
		const { db, schema, orm } = fixture;
		const rows = await db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, portfolioId));
		expect(rows).toEqual([]);
	});

	it("compares a changed exit with the stored entry", async () => {
		const id = await fixture.log(portfolioId);
		const edit = (exitDate: string, expectedRevision: number) =>
			fixture.trading.updateTrade({ data: { id, exitDate, expectedRevision } });
		await expect(edit(BEFORE, 0)).rejects.toThrow(CloseError.ExitBeforeEntry);
		expect(await fixture.tradeRow(id)).toMatchObject({
			exitDate: new Date(share.exitDate),
			editRevision: 0,
		});
		await edit(share.entryDate, 0);
		expect((await fixture.tradeRow(id)).exitDate).toEqual(
			new Date(share.entryDate),
		);
	});

	it("keeps a closed trade with no exit time readable and editable", async () => {
		const id = await fixture.log(portfolioId);
		const { db, schema, orm } = fixture;
		await db
			.update(schema.trades)
			.set({ exitDate: null })
			.where(orm.eq(schema.trades.id, id));
		await fixture.trading.updateTrade({
			data: { id, notes: "Late note", fees: "1", expectedRevision: 0 },
		});
		expect(await fixture.tradeRow(id)).toMatchObject({
			status: TradeStatus.Closed,
			exitDate: null,
			notes: "Late note",
			netPnl: "99.00",
		});
	});
});
