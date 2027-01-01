import { createServerFn } from "@tanstack/react-start";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { saveAccount } from "@/db/account-currency";
import { accountInUse, ensureDefaultPortfolio } from "@/db/portfolios";
import { inOwnAccount } from "@/db/sample-rows";
import {
	cashFlows,
	portfolios,
	reviewPeriods,
	trades,
	userOnboarding,
} from "@/db/schema";
import { liveTrade } from "@/db/trade-filter";
import { AccountEntryKind } from "@/lib/account-entry";
import { firstAccountSchema, type OnboardingFacts } from "@/lib/onboarding";
import { ReviewKind, ReviewStatus } from "@/lib/review";
import { authMiddleware } from "./auth-middleware";

export type OnboardingState = {
	facts: OnboardingFacts;
	isDismissed: boolean;
};

/** The own work of the trader. The sample account does not count. */
export const getOnboarding = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }): Promise<OnboardingState> => {
		const { userId } = context;

		const [configured, deposit, trade, review, dismissal] = await Promise.all([
			db
				.select({ id: portfolios.id })
				.from(portfolios)
				.where(
					and(
						eq(portfolios.userId, userId),
						eq(portfolios.isSample, false),
						isNotNull(portfolios.reviewTimezone),
					),
				)
				.limit(1),
			db
				.select({ id: cashFlows.id })
				.from(cashFlows)
				.where(
					and(
						eq(cashFlows.userId, userId),
						eq(cashFlows.kind, AccountEntryKind.Deposit),
						inOwnAccount(cashFlows.portfolioId),
					),
				)
				.limit(1),
			db
				.select({ id: trades.id })
				.from(trades)
				.where(
					and(
						liveTrade,
						eq(trades.userId, userId),
						inOwnAccount(trades.portfolioId),
					),
				)
				.limit(1),
			db
				.select({ id: reviewPeriods.id })
				.from(reviewPeriods)
				.where(
					and(
						eq(reviewPeriods.userId, userId),
						eq(reviewPeriods.kind, ReviewKind.Daily),
						eq(reviewPeriods.status, ReviewStatus.Complete),
						inOwnAccount(reviewPeriods.portfolioId),
					),
				)
				.limit(1),
			db
				.select({ dismissedAt: userOnboarding.dismissedAt })
				.from(userOnboarding)
				.where(eq(userOnboarding.userId, userId)),
		]);

		const hasTrades = trade.length > 0;
		return {
			facts: {
				// A trade proves the account works, even for users who never opened setup.
				isAccountConfigured: configured.length > 0 || hasTrades,
				hasFunding: deposit.length > 0,
				hasTrades,
				hasCompletedReview: review.length > 0,
			},
			isDismissed: dismissal[0]?.dismissedAt != null,
		};
	});

export const setOnboardingDismissed = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(z.object({ isDismissed: z.boolean() }))
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const dismissedAt = data.isDismissed ? new Date() : null;

		await db
			.insert(userOnboarding)
			.values({ userId, dismissedAt })
			.onConflictDoUpdate({
				target: userOnboarding.userId,
				set: { dismissedAt },
			});

		return { isDismissed: data.isDismissed };
	});

async function findPrimaryPortfolio(userId: string) {
	const [primary] = await db
		.select({ id: portfolios.id })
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
	return primary;
}

/**
 * Creates the user's first account, or finishes the setup of the account a
 * legacy first read already created. It never depends on `getAccounts`.
 */
export const setupFirstAccount = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		firstAccountSchema.partial({ currency: true }).extend({
			accountId: z.number().int().positive().optional(),
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;

		let primary = data.accountId
			? { id: data.accountId }
			: await findPrimaryPortfolio(userId);
		if (!primary) {
			await ensureDefaultPortfolio(userId);
			primary = await findPrimaryPortfolio(userId);
		}
		if (!primary) throw new Error("The account could not be created.");

		const account = await saveAccount(
			{ userId, portfolioId: primary.id },
			{
				name: data.name,
				description: data.broker || null,
				reviewTimezone: data.timezone,
			},
			data.currency ? { to: data.currency, isRename: false } : undefined,
		);
		return { accountId: account.id };
	});
