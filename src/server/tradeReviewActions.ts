import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireOwnedPortfolio } from "@/db/portfolios";
import {
	loadTradeAnnotation,
	writeExecutionRating,
	writeTradeAnnotation,
	writeTradeMistake,
} from "@/db/review-annotations";
import { MAX_EXECUTION_RATING } from "@/lib/trade";
import { authMiddleware } from "./auth-middleware";

const scope = z.object({
	portfolioId: z.number().int().positive(),
	id: z.number().int().positive(),
});
export const getTradeReviewAnnotation = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(scope)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		await requireOwnedPortfolio(userId, data.portfolioId);
		const annotation = await loadTradeAnnotation(
			userId,
			data.portfolioId,
			data.id,
		);
		return {
			revision: annotation.trade.annotationRevision,
			fields: { notes: annotation.trade.notes ?? "" },
			reviewed: annotation.reviewed,
			fingerprint: annotation.executionFingerprint,
		};
	});
export const saveTradeReviewAnnotation = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		scope.extend({
			expectedRevision: z.number().int().nonnegative(),
			notes: z.string().max(20000),
			review: z.enum(["KEEP", "COMPLETE", "REOPEN"]).default("KEEP"),
			expectedFingerprint: z.string().optional(),
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		await requireOwnedPortfolio(userId, data.portfolioId);
		return writeTradeAnnotation(userId, data);
	});

/** `expected` holds the mistake that the trader saw, and the ones that they chose since. */
export const saveTradeMistake = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			id: z.number().int().positive(),
			expected: z.array(z.string()).min(1).max(50),
			mistake: z.string(),
		}),
	)
	.handler(async ({ data, context }) => {
		await writeTradeMistake(context.userId, data);
		return { success: true };
	});

export const saveExecutionRating = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			id: z.number().int().positive(),
			rating: z.number().int().min(0).max(MAX_EXECUTION_RATING).nullable(),
		}),
	)
	.handler(({ data, context }) => writeExecutionRating(context.userId, data));
