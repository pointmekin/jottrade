import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { answerPromise } from "@/db/review-answer";
import { loadReviewList } from "@/db/review-list";
import { loadPromiseRows } from "@/db/review-promise";
import { appendNextAction, reopenReview, saveReview } from "@/db/review-writes";
import { readReview } from "@/db/reviews";
import { dayClockSchema } from "@/lib/analysis-scope";
import { promiseHistory } from "@/lib/promise-history";
import { reviewFieldsSchema } from "@/lib/review";
import { reviewDaySchema, reviewScopeSchema } from "@/lib/review-period";
import { authMiddleware } from "./auth-middleware";

export const getReviewPeriod = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(reviewScopeSchema)
	.handler(async ({ data, context }) => {
		const [review, promiseRows] = await Promise.all([
			readReview(context.userId, data),
			loadPromiseRows(context.userId, data.portfolioId),
		]);
		return {
			...review,
			promiseHistory: promiseHistory(
				promiseRows,
				{ kind: data.kind, ...review.window },
				review.promise,
			),
		};
	});
/** The days or weeks beside the review. Without `from`, they start at the first trade. */
export const getReviewList = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		reviewScopeSchema
			.omit({ start: true })
			.extend({ from: reviewDaySchema.optional(), to: reviewDaySchema }),
	)
	.handler(async ({ data, context }) => loadReviewList(context.userId, data));
export const saveReviewPeriod = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		reviewScopeSchema.extend({
			expectedRevision: z.number().int().nonnegative(),
			fields: reviewFieldsSchema,
			complete: z.boolean().default(false),
			day: dayClockSchema.optional(),
		}),
	)
	.handler(async ({ data, context }) => saveReview(context.userId, data));
export const reopenReviewPeriod = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			portfolioId: z.number().int().positive(),
			id: z.number().int().positive(),
			expectedRevision: z.number().int().nonnegative(),
		}),
	)
	.handler(async ({ data, context }) =>
		reopenReview(
			context.userId,
			data.portfolioId,
			data.id,
			data.expectedRevision,
		),
	);
export const addReviewNextAction = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			portfolioId: z.number().int().positive(),
			line: z.string().trim().min(1).max(1000),
		}),
	)
	.handler(async ({ data, context }) =>
		appendNextAction(context.userId, data.portfolioId, data.line),
	);
/** "Kept it", "Did not" and Undo. Without `review`, the answer goes to the daily review of today. */
export const answerReviewPromise = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			portfolioId: z.number().int().positive(),
			review: reviewScopeSchema.omit({ portfolioId: true }).optional(),
			promiseReviewId: z.number().int().positive(),
			kept: z.boolean().nullable(),
		}),
	)
	.handler(async ({ data, context }) => answerPromise(context.userId, data));
