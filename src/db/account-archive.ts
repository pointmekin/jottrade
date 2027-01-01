import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
	accountInUse,
	ensureDefaultPortfolio,
	lockEveryPortfolio,
	requireOwnedPortfolio,
} from "@/db/portfolios";
import { portfolios } from "@/db/schema";

const owned = (userId: string, portfolioId: number) =>
	and(eq(portfolios.id, portfolioId), eq(portfolios.userId, userId));

/**
 * The lock of every account makes two archives wait for each other, so the last
 * account in use stays in use. A second archive of the same account changes nothing.
 */
export async function archiveAccount(userId: string, portfolioId: number) {
	const account = await requireOwnedPortfolio(userId, portfolioId);
	if (account.isSample)
		throw new Error("Remove the sample account when you no longer need it.");
	const hasOther = sql`EXISTS (SELECT 1 FROM portfolios other WHERE other.user_id = ${userId} AND other.id <> ${portfolioId} AND NOT other.is_sample AND other.archived_at IS NULL)`;
	await db.batch([
		lockEveryPortfolio(userId),
		db
			.update(portfolios)
			.set({ archivedAt: sql`now()`, isDefault: false })
			.where(and(owned(userId, portfolioId), accountInUse, hasOther)),
		db
			.update(portfolios)
			.set({ isDefault: true })
			.where(
				and(
					sql`${portfolios.id} = (SELECT min(id) FROM portfolios WHERE user_id = ${userId} AND NOT is_sample AND archived_at IS NULL)`,
					sql`NOT EXISTS (SELECT 1 FROM portfolios WHERE user_id = ${userId} AND is_default)`,
				),
			),
	]);
	const { archivedAt } = await requireOwnedPortfolio(userId, portfolioId);
	if (!archivedAt)
		throw new Error(
			"This is the only account that you use. Add another account first.",
		);
}

export async function restoreAccount(userId: string, portfolioId: number) {
	await requireOwnedPortfolio(userId, portfolioId);
	await db
		.update(portfolios)
		.set({ archivedAt: null })
		.where(owned(userId, portfolioId));
	await ensureDefaultPortfolio(userId);
}
