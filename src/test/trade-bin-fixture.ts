import { randomUUID } from "node:crypto";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

/** The database client and the server functions of the bin tests, only on a disposable database. */
export async function openBinFixture(session: { userId: string }) {
	const verifyUrl = process.env.VERIFY_DATABASE_URL;
	const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
	if (!target.ok || !target.database.startsWith("jottrade_test_"))
		throw new Error("These tests need a disposable jottrade_test_* database.");
	if (process.env.DATABASE_URL !== verifyUrl)
		throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
	const { db } = await import("@/db");
	const schema = await import("@/db/schema");
	const orm = await import("drizzle-orm");
	const bin = await import("@/server/tradeBinActions");
	const { deleteTrade, createTrade } = await import("@/server/tradeActions");
	const { eq, inArray, sql } = orm;
	const { trades, user, portfolios } = schema;
	const users: string[] = [];

	async function newUser() {
		const id = `bin-${randomUUID()}`;
		await db.insert(user).values({
			id,
			name: "Bin Fixture",
			email: `${id}@jottrade.test`,
			emailVerified: false,
		});
		users.push(id);
		session.userId = id;
		return id;
	}
	async function newAccount(currency = "USD") {
		const [created] = await db
			.insert(portfolios)
			.values({
				userId: session.userId,
				name: "Bin account",
				currency,
				reviewTimezone: "UTC",
				reviewWeekStartsOn: 1,
			})
			.returning({ id: portfolios.id });
		return created.id;
	}
	/** A user with one account and one closed trade. */
	async function newTrade(
		values: Partial<typeof trades.$inferInsert> = {},
		portfolioId?: number,
	) {
		if (!portfolioId) await newUser();
		const [trade] = await db
			.insert(trades)
			.values({
				userId: session.userId,
				portfolioId: portfolioId ?? (await newAccount()),
				symbol: "EURUSD",
				side: TradeSide.Long,
				status: TradeStatus.Closed,
				entryDate: new Date("2026-09-01T08:00:00Z"),
				entryPrice: "1.1",
				quantity: "0.1",
				exitDate: new Date("2026-09-01T10:00:00Z"),
				exitPrice: "1.105",
				netPnl: "50",
				...values,
			})
			.returning();
		return trade;
	}
	const read = async (id: number) =>
		(await db.select().from(trades).where(eq(trades.id, id))).at(0);
	const remove = (id: number) => deleteTrade({ data: { id } });
	const restore = (id: number) => bin.restoreDeletedTrade({ data: { id } });
	const removeForGood = (id: number) =>
		bin.deleteTradeForGood({ data: { id } });
	const listed = async () =>
		(await bin.getDeletedTrades()).map((trade) => trade.id);
	/** Moves the moment of the delete, so the test does not wait 30 days. */
	const makeOlder = (id: number, days: number) =>
		db
			.update(trades)
			.set({ deletedAt: sql`now() - make_interval(hours => ${days * 24})` })
			.where(eq(trades.id, id));
	const close = async () => {
		session.userId = "";
		if (!users.length) return;
		// The link of a review to its trade does not cascade.
		await db
			.delete(schema.reviewPeriods)
			.where(inArray(schema.reviewPeriods.userId, users));
		await db.delete(user).where(inArray(user.id, users));
	};
	return {
		db,
		schema,
		orm,
		createTrade,
		newUser,
		newAccount,
		newTrade,
		read,
		remove,
		restore,
		removeForGood,
		listed,
		makeOlder,
		close,
	};
}

export type BinFixture = Awaited<ReturnType<typeof openBinFixture>>;
