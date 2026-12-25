import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
	loadReviewPreferences,
	previewDayChange,
	saveReviewPreferences,
} from "@/db/review-preferences";
import { dayClockSchema } from "@/lib/analysis-scope";
import { reviewPreferencesSchema } from "@/lib/review-period";
import { authMiddleware } from "./auth-middleware";

const accountSchema = z.object({ portfolioId: z.number().int().positive() });

export const getReviewPreferences = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(accountSchema)
	.handler(({ data, context }) =>
		loadReviewPreferences(context.userId, data.portfolioId),
	);

export const updateReviewPreferences = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(reviewPreferencesSchema)
	.handler(({ data, context }) => saveReviewPreferences(context.userId, data));

/** What a new time zone or day end would change. It saves nothing. */
export const getDayChangePreview = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		accountSchema.extend({
			account: dayClockSchema,
			from: dayClockSchema,
			to: dayClockSchema,
		}),
	)
	.handler(({ data, context }) => previewDayChange(context.userId, data));
