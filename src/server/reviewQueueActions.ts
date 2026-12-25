import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { countReviewQueue, readReviewQueue } from "@/db/review-queue";
import { authMiddleware } from "./auth-middleware";

const portfolioId = z.number().int().positive();

/** Only the number, for the sidebar of every page. The Reviews page reads the list. */
export const getReviewQueueCount = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(z.object({ portfolioId }))
	.handler(async ({ data, context }) => {
		const { userId } = context;
		await requireOwnedPortfolio(userId, data.portfolioId);
		return countReviewQueue({ ...data, userId, openTrades: false });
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
