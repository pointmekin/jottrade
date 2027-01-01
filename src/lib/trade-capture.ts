import { z } from "zod";
import { TradeConfidence, TradeSide, TradeStatus } from "./trade";
import { newCloseIssues } from "./trade-close";
import {
	optionalPositiveDecimal,
	positiveDecimal,
	riskInputSchema,
} from "./trade-risk-schema";
import { TAG_FILTER_LIMIT } from "./trade-tag";

const optionalDate = z
	.string()
	.refine(
		(v) => v === "" || Number.isFinite(Date.parse(v)),
		"Enter a valid date.",
	)
	.optional();
export const tradeCaptureSchema = riskInputSchema.extend({
	symbol: z
		.string()
		.trim()
		.min(1)
		.max(40)
		.transform((s) => s.toUpperCase()),
	side: z.enum(TradeSide),
	entryDate: z
		.string()
		.refine((v) => Number.isFinite(Date.parse(v)), "Enter a valid entry date."),
	entryPrice: positiveDecimal,
	quantity: positiveDecimal,
	targetPrice: optionalPositiveDecimal.nullable(),
	exitPrice: optionalPositiveDecimal,
	exitDate: optionalDate,
	exitQuoteToAccountRate: optionalPositiveDecimal,
	fees: z
		.string()
		.trim()
		.refine(
			(v) => v === "" || (Number.isFinite(Number(v)) && Number(v) >= 0),
			"Fees must be nonnegative.",
		)
		.optional(),
	notes: z.string().optional(),
	ruleNote: z.string().trim().max(500).optional(),
	status: z.enum(TradeStatus).optional(),
	setupId: z.number().int().positive().nullable().optional(),
	confidence: z.enum(TradeConfidence).nullable().optional(),
	tagIds: z.array(z.number().int().positive()).max(TAG_FILTER_LIMIT).optional(),
});

export function refineNewClose(
	values: Parameters<typeof newCloseIssues>[0],
	context: z.RefinementCtx,
) {
	for (const { field, message } of newCloseIssues(values))
		context.addIssue({ code: "custom", path: [field], message });
}

/** A trade that is not saved yet. An edit compares with the saved trade: `closeIssuesForUpdate`. */
export const newTradeSchema = tradeCaptureSchema.superRefine(refineNewClose);
export type TradeCaptureValues = z.infer<typeof tradeCaptureSchema>;
export type TradeCaptureDraft = Partial<TradeCaptureValues> & {
	portfolioId: number;
};
