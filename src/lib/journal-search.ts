import { z } from "zod";
import { type AccountScope, isAccountGroup } from "./account-scope";
import { SymbolMatch, tradeFilterSchema } from "./analysis-scope";
import { HabitGroup } from "./insights";
import {
	DEFAULT_PERIOD,
	PeriodPreset,
	type PeriodSelection,
	periodDays,
	resolvePeriod,
} from "./period";
import { PlanAdherence } from "./playbook-check";
import { RuleOutcome } from "./risk-rule-evaluation";
import { TradeConfidence, TradeSide, TradeStatus } from "./trade";
import { SortDirection, TradeSortField } from "./trade-sort";
import { parseTagIds, TagMatch } from "./trade-tag";
import { type DayClock, deviceClock } from "./trading-day";
import { sessionKeySchema } from "./trading-session";

export const JournalView = {
	All: "all",
	Trades: "trades",
	Adjustments: "adjustments",
	Funding: "funding",
} as const;

export type JournalView = (typeof JournalView)[keyof typeof JournalView];

export const JournalIntent = { Log: "log" } as const;

export const NO_STRATEGY = "none" as const;

/** One scope in the URL of the journal, the dashboard and the calendar. */
export const scopeSearchSchema = z.object({
	symbol: z.string().optional(),
	symbolMatch: z.enum(SymbolMatch).optional(),
	side: z.enum(TradeSide).optional(),
	status: z.enum(TradeStatus).optional(),
	setupId: z.string().optional(),
	adherence: z.enum(PlanAdherence).optional(),
	ruleCheck: z.enum(RuleOutcome).optional(),
	confidence: z.string().optional(),
	mistake: z.string().optional(),
	tags: z.string().optional(),
	tagMatch: z.enum(TagMatch).optional(),
	weekday: tradeFilterSchema.shape.weekday.catch(undefined),
	entryHour: tradeFilterSchema.shape.entryHour.catch(undefined),
	session: sessionKeySchema.optional().catch(undefined),
	habit: z.string().optional(),
	period: z.enum(PeriodPreset).default(DEFAULT_PERIOD),
	dateFrom: z.string().optional(),
	dateTo: z.string().optional(),
	savedView: z.number().int().positive().optional().catch(undefined),
});

export type ScopeSearch = z.infer<typeof scopeSearchSchema>;

export const SCOPE_SEARCH_KEYS = scopeSearchSchema.keyof().options;

export const toSelection = (
	search: Pick<ScopeSearch, "period" | "dateFrom" | "dateTo">,
): PeriodSelection => ({
	preset: search.period,
	from: search.dateFrom,
	to: search.dateTo,
});

/** Always has the three names, so old custom dates leave the address with their period. */
export const toPeriodSearch = ({ preset, from, to }: PeriodSelection) => ({
	period: preset,
	dateFrom: from,
	dateTo: to,
});

/** Explicit undefined values, so a merge with the current search and retainSearchParams both drop them. */
export const CLEARED_TRADE_FILTERS = {
	symbol: undefined,
	symbolMatch: undefined,
	side: undefined,
	status: undefined,
	setupId: undefined,
	adherence: undefined,
	ruleCheck: undefined,
	confidence: undefined,
	mistake: undefined,
	tags: undefined,
	tagMatch: undefined,
	weekday: undefined,
	entryHour: undefined,
	session: undefined,
	habit: undefined,
} satisfies Partial<ScopeSearch>;

export const journalSearchSchema = scopeSearchSchema.extend({
	intent: z.enum(JournalIntent).optional(),
	/** Old addresses have it. Trades shows one list, and the other two views open in Settings. */
	view: z.enum(JournalView).optional().catch(undefined),
	/** The trade in the side panel. */
	trade: z.number().int().positive().optional().catch(undefined),
	page: z.number().int().min(1).default(1).catch(1),
	sort: z.enum(TradeSortField).optional().catch(undefined),
	dir: z.enum(SortDirection).optional().catch(undefined),
});

export type JournalSearch = z.infer<typeof journalSearchSchema>;

/** Old links used from/to; they map once to the shared dateFrom/dateTo names. */
export const dashboardSearchSchema = scopeSearchSchema
	.extend({ from: z.string().optional(), to: z.string().optional() })
	.transform(({ from, to, ...search }) => ({
		...search,
		dateFrom: search.dateFrom ?? from,
		dateTo: search.dateTo ?? to,
	}));

export type DashboardSearch = z.infer<typeof dashboardSearchSchema>;

const CONFIDENCE_LEVELS = new Set<string>(Object.values(TradeConfidence));

const splitList = (value?: string) => value?.split(",").filter(Boolean);

const HABIT_GROUPS = new Set<string>(Object.values(HabitGroup));

export const toHabitGroups = (habit?: string) =>
	splitList(habit)?.filter((value): value is HabitGroup =>
		HABIT_GROUPS.has(value),
	);

function toSetupFilter(setupId?: string) {
	if (setupId === NO_STRATEGY) return NO_STRATEGY;
	return setupId ? Number(setupId) : undefined;
}

export function toTradeQuery(
	search: ScopeSearch & Pick<Partial<JournalSearch>, "page" | "sort" | "dir">,
	range: { from: Date | null; to: Date | null },
	{ timeZone, dayEndsAt }: DayClock,
) {
	const confidence = splitList(search.confidence)?.filter(
		(value): value is TradeConfidence => CONFIDENCE_LEVELS.has(value),
	);
	return {
		symbol: search.symbol,
		symbolMatch: search.symbolMatch,
		side: search.side,
		status: search.status,
		setupId: toSetupFilter(search.setupId),
		adherence: search.adherence,
		ruleCheck: search.ruleCheck,
		confidence,
		mistake: splitList(search.mistake),
		tagIds: parseTagIds(search.tags),
		tagMatch: search.tagMatch,
		weekday: search.weekday,
		entryHour: search.entryHour,
		session: search.session,
		habits: toHabitGroups(search.habit),
		dateFrom: range.from?.toISOString(),
		dateTo: range.to?.toISOString(),
		timeZone,
		dayEndsAt,
		page: search.page,
		sort: search.sort,
		dir: search.dir,
	};
}

/** The filters of an address without a period. Several accounts have no common day, so each uses its own on the server. */
export const toFilterQuery = (
	search: Parameters<typeof toTradeQuery>[0],
	clock: DayClock,
	portfolioId?: AccountScope,
) =>
	toTradeQuery(
		search,
		{ from: null, to: null },
		isAccountGroup(portfolioId) ? deviceClock() : clock,
	);

/** The filters and the period of an address, for the server. For several accounts the period is in days. */
export function toScopeQuery(
	search: Parameters<typeof toTradeQuery>[0],
	clock: DayClock,
	portfolioId?: AccountScope,
) {
	if (!isAccountGroup(portfolioId))
		return toTradeQuery(
			search,
			resolvePeriod(toSelection(search), clock),
			clock,
		);
	const { from, to } = periodDays(toSelection(search), clock);
	return {
		...toFilterQuery(search, clock, portfolioId),
		dateFrom: from,
		dateTo: to,
	};
}

export const ChartGroup = {
	Strategy: "strategy",
	Symbol: "symbol",
	Tag: "tag",
	Adherence: "adherence",
	RuleCheck: "ruleCheck",
	Weekday: "weekday",
	EntryHour: "entryHour",
	Session: "session",
	Side: "side",
} as const;

export type ChartGroup = (typeof ChartGroup)[keyof typeof ChartGroup];

/** Opens only closed trades, because the chart groups count closed trades. */
export function drillDownSearch(group: ChartGroup, key: string) {
	return { ...groupFilter(group, key), status: TradeStatus.Closed };
}

function groupFilter(group: ChartGroup, key: string) {
	switch (group) {
		case ChartGroup.Strategy:
			return { setupId: key };
		case ChartGroup.Symbol:
			return { symbol: key, symbolMatch: SymbolMatch.Exact };
		case ChartGroup.Tag:
			return { tags: key };
		case ChartGroup.Adherence:
			return { adherence: z.enum(PlanAdherence).parse(key) };
		case ChartGroup.RuleCheck:
			return { ruleCheck: z.enum(RuleOutcome).parse(key) };
		case ChartGroup.Weekday:
			return { weekday: Number(key) };
		case ChartGroup.EntryHour:
			return { entryHour: Number(key) };
		case ChartGroup.Session:
			return { session: key };
		case ChartGroup.Side:
			return { side: z.enum(TradeSide).parse(key) };
	}
}

/** Adds a group to the groups in the scope, so the list has the same trades as the row. */
export const habitGroupSearch = (
	scope: Partial<ScopeSearch>,
	group: string,
) => ({
	habit: [...new Set([...(splitList(scope.habit) ?? []), group])].join(","),
	status: TradeStatus.Closed,
});
