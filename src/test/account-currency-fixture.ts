import { randomUUID } from "node:crypto";
import { AccountEntryKind } from "@/lib/account-entry";
import { Broker } from "@/lib/broker";
import { TradeSide } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

export const share = {
	symbol: "SAP",
	side: TradeSide.Long,
	entryDate: "2026-10-01T10:00:00.000Z",
	entryPrice: "100",
	quantity: "10",
	initialStopPrice: "95",
	confirmedUnitQuoteCurrency: "EUR",
	exitPrice: "110",
	exitDate: "2026-10-01T12:00:00.000Z",
};
export const gold = {
	...share,
	symbol: "XAUUSD",
	confirmedUnitQuoteCurrency: "",
};

export type CurrencyFixture = Awaited<ReturnType<typeof currencyFixture>>;

/** Loads the server code on the disposable database of `npm run verify`. The caller mocks the session. */
export async function currencyFixture(
	verifyUrl: string | undefined,
	session: { userId: string },
) {
	const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
	if (
		!target.ok ||
		!target.database.startsWith("jottrade_test_") ||
		process.env.DATABASE_URL !== verifyUrl
	)
		throw new Error("These tests need a disposable jottrade_test_* database.");
	const { db } = await import("@/db");
	const schema = await import("@/db/schema");
	const orm = await import("drizzle-orm");
	const accounts = await import("@/server/portfolioActions");
	const trading = await import("@/server/tradeActions");
	const entries = await import("@/server/cashFlowActions");
	const rules = await import("@/server/riskRuleActions");
	const users: string[] = [];

	/** A new user with one account. The calls that follow are from this user. */
	async function newAccount(currency = "EUR") {
		const userId = `currency-${randomUUID()}`;
		await db.insert(schema.user).values({
			id: userId,
			name: "Currency Fixture",
			email: `${userId}@jottrade.test`,
		});
		users.push(userId);
		session.userId = userId;
		const [{ id }] = await db
			.insert(schema.portfolios)
			.values({ userId, name: "Main", currency, reviewTimezone: "UTC" })
			.returning();
		return id;
	}

	return {
		db,
		schema,
		orm,
		accounts,
		trading,
		rules,
		newAccount,
		currencyOf: async (id: number) =>
			(await accounts.getAccounts()).find((account) => account.id === id)
				?.currency,
		change: (id: number, currency: string, isCurrencyRename?: boolean) =>
			accounts.updateAccount({ data: { id, currency, isCurrencyRename } }),
		log: async (portfolioId: number, trade: object = share) =>
			(
				await trading.createTrade({
					data: { ...share, ...trade, portfolioId },
				})
			).id,
		addEntry: (portfolioId: number, kind: AccountEntryKind, amount: number) =>
			entries.addCashFlow({
				data: { portfolioId, occurredAt: "2026-10-01", amount, kind },
			}),
		deposit: (portfolioId: number) =>
			entries.addCashFlow({
				data: {
					portfolioId,
					occurredAt: "2026-10-01",
					amount: 1000,
					kind: AccountEntryKind.Deposit,
				},
			}),
		tradeRow: async (id: number) => {
			const [row] = await db
				.select()
				.from(schema.trades)
				.where(orm.eq(schema.trades.id, id));
			return row;
		},
		connect: (portfolioId: number, currency: string) =>
			db.insert(schema.brokerConnections).values({
				userId: session.userId,
				portfolioId,
				broker: Broker.Exness,
				externalAccountId: randomUUID(),
				encryptedKey: "unused",
				keyHint: "unused",
				account: { currency } as never,
			}),
		/** As before this rule: the currency changed and nothing else did. */
		forceCurrency: (id: number, currency: string) =>
			db
				.update(schema.portfolios)
				.set({ currency })
				.where(orm.eq(schema.portfolios.id, id)),
		cleanUp: async () => {
			if (!users.length) return;
			// A trade in a review cannot go before the review.
			await db
				.delete(schema.reviewPeriods)
				.where(orm.inArray(schema.reviewPeriods.userId, users));
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
		},
	};
}
