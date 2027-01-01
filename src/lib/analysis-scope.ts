import { z } from "zod";
import { accountScopeSchema } from "./account-scope";
import type { DateRange } from "./analytics";
import { isValidTimeZone } from "./date";
import { HabitGroup } from "./insights";
import { PlanAdherence } from "./playbook-check";
import { RuleOutcome } from "./risk-rule-evaluation";
import { TradeConfidence, TradeSide, TradeStatus } from "./trade";
import { TAG_FILTER_LIMIT, TagMatch } from "./trade-tag";
import { dayEndsAtSchema, MIDNIGHT } from "./trading-day";
import { type SessionWindow, sessionKeySchema } from "./trading-session";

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

/** An instant, or a trading day. A day starts and ends on the clock of each account. */
export const periodBoundSchema = z.union([z.iso.datetime(), z.iso.date()]);

/**
 * The client resolves a period preset, then sends absolute bounds with the day
 * that it used. That keeps "this month" the same in the client and the server.
 * For several accounts the bounds are days, because their days can end at
 * different moments.
 */
export const tradeFilterSchema = z.object({
	portfolioId: accountScopeSchema,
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
	/** By the entry. The key of a session of the trader, or of `OTHER_SESSION`. */
	session: sessionKeySchema.optional(),
	/** A trade must be in each group. */
	habits: z.array(z.enum(HabitGroup)).optional(),
	dateFrom: periodBoundSchema.optional(),
	dateTo: periodBoundSchema.optional(),
	timeZone: timeZoneSchema.optional(),
	dayEndsAt: dayEndsAtSchema.optional(),
});

export type TradeFilter = z.infer<typeof tradeFilterSchema>;

/** The filter on one account, with instants as bounds. Only `resolveAccounts` makes one from a request. */
export type AccountFilter = Omit<TradeFilter, "portfolioId"> & {
	portfolioId: number;
	/** The trades of `HabitGroup.AddedToLosing`. Only the server sets it. */
	losingAddIds?: number[];
	/** The list that `session` names one of. Only the server sets it. */
	sessions?: SessionWindow[];
};

export const analysisScopeSchema = tradeFilterSchema.extend({
	timeZone: timeZoneSchema.default("UTC"),
	/** A page that is older than the setting does not send it. */
	dayEndsAt: dayEndsAtSchema.default(MIDNIGHT),
});

export type AnalysisScope = z.infer<typeof analysisScopeSchema>;

/** For the rules, which belong to one account. */
export const oneAccountScopeSchema = analysisScopeSchema.extend({
	portfolioId: z.number().int().positive(),
	dateFrom: z.iso.datetime().optional(),
	dateTo: z.iso.datetime().optional(),
});

export type AccountAnalysisScope = Omit<AnalysisScope, "portfolioId"> & {
	portfolioId: number;
};

/** Cash flows have no trade attributes, so only the account and the period scope them. */
export function isTradeAttributeFiltered(filter: Partial<TradeFilter>) {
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
