import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { portfolios } from "@/db/schema";
import { isDivisionByZero } from "@/db/unique-violation";
import { ACCOUNT_ARCHIVED } from "@/lib/account";
import { DEFAULT_CURRENCY } from "@/lib/currency";

/** The one condition for "not archived". A read that offers or adds up accounts uses it. */
export const accountInUse = isNull(portfolios.archivedAt);

export async function requireOwnedPortfolio(
	userId: string,
	portfolioId: number,
) {
	const [portfolio] = await db
		.select({
			id: portfolios.id,
			name: portfolios.name,
			currency: portfolios.currency,
			reviewTimezone: portfolios.reviewTimezone,
			dayEndsAt: portfolios.dayEndsAt,
			startingBalance: portfolios.startingBalance,
			overallLossLimit: portfolios.overallLossLimit,
			profitTarget: portfolios.profitTarget,
			overallLimitKind: portfolios.overallLimitKind,
			overallLimitStop: portfolios.overallLimitStop,
			overallLimitStopBalance: portfolios.overallLimitStopBalance,
			isSample: portfolios.isSample,
			archivedAt: portfolios.archivedAt,
		})
		.from(portfolios)
		.where(and(eq(portfolios.id, portfolioId), eq(portfolios.userId, userId)));
	if (!portfolio) throw new Error("Account not found.");
	return portfolio;
}

/** For a write that adds a record. An archived account takes nothing new, also from a page that still shows it. */
export async function requireAccountInUse(userId: string, portfolioId: number) {
	const portfolio = await requireOwnedPortfolio(userId, portfolioId);
	if (portfolio.archivedAt) throw new Error(ACCOUNT_ARCHIVED);
	return portfolio;
}

/** For an import or a broker connection. Records of the trader never go into the sample account. */
export async function requireImportAccount(
	userId: string,
	portfolioId: number,
) {
	const portfolio = await requireAccountInUse(userId, portfolioId);
	if (portfolio.isSample)
		throw new Error(
			"The sample account holds only invented trades. Choose an account of your own.",
		);
	return portfolio;
}

/** Does not throw: a foreign account has no trades for this user, so the currency does not matter. */
export async function loadPortfolioCurrency(
	userId: string,
	portfolioId: number,
) {
	const [portfolio] = await db
		.select({ currency: portfolios.currency })
		.from(portfolios)
		.where(and(eq(portfolios.id, portfolioId), eq(portfolios.userId, userId)));
	return portfolio?.currency ?? DEFAULT_CURRENCY;
}

/** Serializes a trade write with deleteStrategy, which locks the same rows first. */
export const lockPortfolio = (userId: string, portfolioId: number) =>
	db.execute(
		sql`SELECT id FROM portfolios WHERE id=${portfolioId} AND user_id=${userId} FOR UPDATE`,
	);

/** For a write of one trade that does not know its account yet. In the order of the ids, as `lockPortfolios`. */
export const lockEveryPortfolio = (userId: string) =>
	db.execute(
		sql`SELECT id FROM portfolios WHERE user_id=${userId} ORDER BY id FOR UPDATE`,
	);

/**
 * Locks the account and rolls back the batch when its currency is not the one that the
 * amounts of this write are in. Run the batch in `inCurrency`.
 */
export const lockPortfolioInCurrency = (
	userId: string,
	portfolioId: number,
	currency: string,
) =>
	db.execute(
		sql`SELECT 1/count(*)::int FROM (SELECT id FROM portfolios WHERE id=${portfolioId} AND user_id=${userId} AND COALESCE(currency,${DEFAULT_CURRENCY})=${currency} FOR UPDATE) AS locked`,
	);

/** `lockPortfolioInCurrency` for a write that adds a record: it also rolls back when another tab archived the account. */
export const lockAccountInUse = (
	userId: string,
	portfolioId: number,
	currency: string,
) =>
	db.execute(
		sql`SELECT 1/count(*)::int FROM (SELECT id FROM portfolios WHERE id=${portfolioId} AND user_id=${userId} AND COALESCE(currency,${DEFAULT_CURRENCY})=${currency} AND archived_at IS NULL FOR UPDATE) AS locked`,
	);

/** Runs a write that uses one of the two locks above, and says so when the currency changed. */
export async function inCurrency<T>(
	{ userId, portfolioId }: { userId: string; portfolioId: number },
	currency: string,
	write: () => Promise<T>,
): Promise<T> {
	try {
		return await write();
	} catch (error) {
		if (
			isDivisionByZero(error) &&
			(await loadPortfolioCurrency(userId, portfolioId)) !== currency
		)
			throw new Error(
				"The currency of this account changed while you worked, so nothing was saved. Reload the page and try again.",
			);
		throw error;
	}
}

/** `inCurrency` for a write with `lockAccountInUse`. It also says when another tab archived the account. */
export async function addInCurrency<T>(
	account: { userId: string; portfolioId: number },
	currency: string,
	write: () => Promise<T>,
): Promise<T> {
	try {
		return await inCurrency(account, currency, write);
	} catch (error) {
		if (isDivisionByZero(error))
			await requireAccountInUse(account.userId, account.portfolioId);
		throw error;
	}
}

/** In the order of the ids, so two edits never wait for each other. */
export const lockPortfolios = (userId: string, portfolioIds: number[]) =>
	db.execute(
		sql`SELECT id FROM portfolios WHERE ${and(eq(portfolios.userId, userId), inArray(portfolios.id, portfolioIds))} ORDER BY id FOR UPDATE`,
	);

/**
 * Gives the user exactly one default account. Sign-up calls it (Better Auth
 * hook in src/lib/auth.ts), and `ensureDefaultAccount` calls it for users who
 * signed up before that hook. It is idempotent and safe under concurrent calls:
 * the partial unique index on (user_id) WHERE is_default turns a second insert
 * into a no-op, and a repair marks the same oldest account in every caller.
 * The sample account and an archived one are never the default one.
 */
export async function ensureDefaultPortfolio(userId: string) {
	const [first] = await db
		.select({ id: portfolios.id, isDefault: portfolios.isDefault })
		.from(portfolios)
		.where(
			and(
				eq(portfolios.userId, userId),
				eq(portfolios.isSample, false),
				accountInUse,
			),
		)
		.orderBy(desc(portfolios.isDefault), asc(portfolios.id))
		.limit(1);
	if (first?.isDefault) return;
	if (!first) {
		await db
			.insert(portfolios)
			.values({
				userId,
				name: "Main account",
				currency: DEFAULT_CURRENCY,
				isDefault: true,
			})
			.onConflictDoNothing();
		return;
	}
	await db
		.update(portfolios)
		.set({ isDefault: true })
		.where(
			and(
				eq(portfolios.id, first.id),
				accountInUse,
				sql`NOT EXISTS (SELECT 1 FROM ${portfolios} WHERE ${portfolios.userId} = ${userId} AND ${portfolios.isDefault})`,
			),
		);
}
