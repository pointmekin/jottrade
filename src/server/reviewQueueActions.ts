import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { resolveAccounts } from "@/db/account-scope";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { countReviewQueue, readReviewQueue } from "@/db/review-queue";
import { accountScopeSchema, isAccountGroup } from "@/lib/account-scope";
import { authMiddleware } from "./auth-middleware";

const portfolioId = z.number().int().positive();

/** Only the number, for the sidebar of every page. "All accounts" adds its accounts. */
export const getReviewQueueCount = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(z.object({ portfolioId: accountScopeSchema }))
	.handler(async ({ data, context }) => {
		const { userId } = context;
		if (!isAccountGroup(data.portfolioId))
			await requireOwnedPortfolio(userId, data.portfolioId);
		const accounts = await resolveAccounts(userId, data);
		const counts = await Promise.all(
			accounts.map((account) =>
				countReviewQueue({
					userId,
					portfolioId: account.portfolioId,
					openTrades: false,
				}),
			),
		);
		return counts.reduce((sum, count) => sum + count, 0);
	});

export const getReviewQueue = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			portfolioId,
			openTrades: z.boolean().default(false),
			page: z.number().int().positive().default(1),
		}),
	)
	.handler(async ({ data: { page, ...scope }, context }) => {
		const { userId } = context;
		await requireOwnedPortfolio(userId, scope.portfolioId);
		return readReviewQueue({ ...scope, userId }, page);
	});
