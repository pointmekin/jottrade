import { z } from "zod";
import type { DateRange } from "./analytics";
import { isValidTimeZone } from "./date";
import { HabitGroup, TradingSession } from "./insights";
import { PlanAdherence } from "./playbook-check";
import { RuleOutcome } from "./risk-rule-evaluation";
import { TradeConfidence, TradeSide, TradeStatus } from "./trade";
import { TAG_FILTER_LIMIT, TagMatch } from "./trade-tag";
import { dayEndsAtSchema, MIDNIGHT } from "./trading-day";

export const SymbolMatch = {
	Contains: "contains",
	Exact: "exact",
} as const;

export type SymbolMatch = (typeof SymbolMatch)[keyof typeof SymbolMatch];

const timeZoneSchema = z
	.string()
	.refine(isValidTimeZone, "Invalid IANA timezone");

export const dayClockSchema = z.object({
	timeZone: timeZoneSchema,
	dayEndsAt: dayEndsAtSchema,
});

/**
 * The client resolves a period preset, then sends absolute bounds with the day
 * that it used. That keeps "this month" the same in the client and the server.
 */
export const tradeFilterSchema = z.object({
	portfolioId: z.number().int().positive(),
	symbol: z.string().optional(),
	symbolMatch: z.enum(SymbolMatch).optional(),
	side: z.enum(TradeSide).optional(),
	status: z.enum(TradeStatus).optional(),
	setupId: z.union([z.number(), z.literal("none")]).optional(),
	adherence: z.enum(PlanAdherence).optional(),
	ruleCheck: z.enum(RuleOutcome).optional(),
	confidence: z.array(z.enum(TradeConfidence)).optional(),
	mistake: z.array(z.string()).optional(),
	tagIds: z.array(z.number().int().positive()).max(TAG_FILTER_LIMIT).optional(),
	tagMatch: z.enum(TagMatch).optional(),
	/** 0 is Sunday. Closed trades by exit, other trades by entry, on its trading day. */
	weekday: z.number().int().min(0).max(6).optional(),
	entryHour: z.number().int().min(0).max(23).optional(),
	/** By the entry, in fixed UTC windows. */
	session: z.enum(TradingSession).optional(),
	/** A trade must be in each group. */
	habits: z.array(z.enum(HabitGroup)).optional(),
	dateFrom: z.iso.datetime().optional(),
	dateTo: z.iso.datetime().optional(),
	timeZone: timeZoneSchema.optional(),
	dayEndsAt: dayEndsAtSchema.optional(),
});

export type TradeFilter = z.infer<typeof tradeFilterSchema>;

export const analysisScopeSchema = tradeFilterSchema.extend({
	timeZone: timeZoneSchema.default("UTC"),
	/** A page that is older than the setting does not send it. */
	dayEndsAt: dayEndsAtSchema.default(MIDNIGHT),
});

export type AnalysisScope = z.infer<typeof analysisScopeSchema>;

/** Cash flows have no trade attributes, so only the account and the period scope them. */
export function isTradeAttributeFiltered(filter: TradeFilter) {
	return Boolean(
		filter.symbol ||
			filter.side ||
			filter.status ||
			filter.setupId !== undefined ||
			filter.adherence ||
			filter.ruleCheck ||
			filter.confidence?.length ||
			filter.mistake?.length ||
			filter.tagIds?.length ||
			filter.weekday !== undefined ||
			filter.entryHour !== undefined ||
			filter.session ||
			filter.habits?.length,
	);
}

export function toDateRange(
	scope: Pick<TradeFilter, "dateFrom" | "dateTo">,
): DateRange {
	return {
		from: scope.dateFrom ? new Date(scope.dateFrom) : null,
		to: scope.dateTo ? new Date(scope.dateTo) : null,
	};
}
