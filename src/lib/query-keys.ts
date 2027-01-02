import type { QueryClient } from "@tanstack/react-query";

export const QueryKey = {
	ImportBatches: "import-batches",
	ImportBatch: "import-batch",
	ImportUndo: "import-undo",
	BrokerConnections: "broker-connections",
	BrokerAutoSync: "broker-auto-sync",
	OpenPosition: "open-position",
	ArchiveEffects: "archive-effects",
	Accounts: "accounts",
	CurrencyUse: "currency-use",
	Onboarding: "onboarding",
	ReviewPeriod: "review-period",
	ReviewList: "review-list",
	ReviewQueue: "review-queue",
	CatchUp: "catch-up",
	TradeReviewAnnotation: "trade-review-annotation",
	ReviewPreferences: "review-preferences",
	DayChangePreview: "day-change-preview",
	AccountEntries: "cash-flows",
	PropEntries: "prop-entries",
	Trades: "trades",
	TradeCounts: "trade-counts",
	DeletedTrades: "deleted-trades",
	FindTrades: "find-trades",
	Trade: "trade",
	TradeNeighbours: "trade-neighbours",
	SimilarTrades: "similar-trades",
	TradeCandles: "trade-candles",
	PositionExecutions: "position-executions",
	GroupSuggestions: "group-suggestions",
	Calendar: "calendar",
	CalendarRuleBreaks: "calendar-rule-breaks",
	CalendarWeekend: "calendar-weekend",
	DailyResults: "daily-results",
	Analytics: "analytics",
	AdvancedAnalytics: "advanced-analytics",
	PerformanceInsights: "performance-insights",
	HabitInsights: "habit-insights",
	Strategies: "strategies",
	Tags: "tags",
	SavedViews: "saved-views",
	SavedSymbols: "saved-symbols",
	TradingSessions: "trading-sessions",
	ChartView: "chart-view",
	TradeTemplates: "trade-templates",
	ImportFormats: "import-formats",
	RiskRules: "risk-rules",
	RuleContext: "rule-context",
	OpenRisk: "open-risk",
	HomeToday: "home-today",
	HomeTrades: "home-trades",
	Challenge: "challenge",
	ChallengeStart: "challenge-start",
	RuleCompliance: "rule-compliance",
	RuleInsights: "rule-insights",
	StrategyPerformance: "strategy-performance",
	PlaybookCheck: "playbook-check",
	ExnessExportScript: "exness-export-script",
	AuthAccounts: "auth-accounts",
	AuthSessions: "auth-sessions",
	ServerSetup: "server-setup",
	AiConnections: "ai-connections",
	ConnectRequest: "connect-request",
} as const;

export type QueryKey = (typeof QueryKey)[keyof typeof QueryKey];

const TRADE_DEPENDENT_KEYS: QueryKey[] = [
	QueryKey.ReviewPeriod,
	QueryKey.ReviewList,
	QueryKey.ReviewQueue,
	QueryKey.TradeReviewAnnotation,
	QueryKey.ImportBatches,
	QueryKey.ImportBatch,
	QueryKey.ImportUndo,
	QueryKey.BrokerConnections,
	QueryKey.OpenPosition,
	QueryKey.Trades,
	QueryKey.TradeCounts,
	QueryKey.DeletedTrades,
	QueryKey.FindTrades,
	QueryKey.Trade,
	QueryKey.SimilarTrades,
	QueryKey.TradeCandles,
	QueryKey.PositionExecutions,
	QueryKey.GroupSuggestions,
	QueryKey.Calendar,
	QueryKey.CalendarRuleBreaks,
	QueryKey.CalendarWeekend,
	QueryKey.DailyResults,
	QueryKey.Analytics,
	QueryKey.AdvancedAnalytics,
	QueryKey.PerformanceInsights,
	QueryKey.HabitInsights,
	QueryKey.StrategyPerformance,
	QueryKey.PlaybookCheck,
	QueryKey.RuleContext,
	QueryKey.OpenRisk,
	QueryKey.HomeToday,
	QueryKey.HomeTrades,
	QueryKey.Challenge,
	QueryKey.ChallengeStart,
	QueryKey.RuleCompliance,
	QueryKey.RuleInsights,
	QueryKey.Accounts,
	QueryKey.CurrencyUse,
	QueryKey.Onboarding,
];

const ACCOUNT_ENTRY_DEPENDENT_KEYS: QueryKey[] = [
	QueryKey.ReviewPeriod,
	QueryKey.ImportBatches,
	QueryKey.ImportBatch,
	QueryKey.ImportUndo,
	QueryKey.BrokerConnections,
	QueryKey.AccountEntries,
	QueryKey.Accounts,
	QueryKey.CurrencyUse,
	QueryKey.Trade,
	QueryKey.Analytics,
	QueryKey.AdvancedAnalytics,
	QueryKey.RuleContext,
	QueryKey.HomeToday,
	QueryKey.RuleCompliance,
	QueryKey.CalendarRuleBreaks,
	QueryKey.RuleInsights,
	QueryKey.Onboarding,
];

function invalidate(queryClient: QueryClient, keys: QueryKey[]) {
	return Promise.all(
		keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
	);
}

export const invalidateTradeQueries = (queryClient: QueryClient) =>
	invalidate(queryClient, TRADE_DEPENDENT_KEYS);

/** They show the note, or hold the edit revision that a saved note raises and the next edit must send. */
const NOTE_DEPENDENT_KEYS = new Set<QueryKey>([
	QueryKey.Trade,
	QueryKey.PositionExecutions,
	QueryKey.PlaybookCheck,
	QueryKey.ReviewPeriod,
]);

type NotedTrade = { id: number; notes?: string | null };
type NotedList = {
	trades: (NotedTrade & { annotationRevision?: number })[];
};

/**
 * Shows a saved note without reading each number of the page again, because a note changes no number.
 * The other reads become old, so each one runs when its page opens or the window gets the focus.
 */
export function showSavedNote(
	queryClient: QueryClient,
	saved: { tradeId: number; notes: string; revision: number },
) {
	const { tradeId, notes, revision } = saved;
	const lists = { queryKey: [QueryKey.Trades] };
	// A list that loads now can bring the text from before this save.
	const isListLoading = queryClient.isFetching(lists) > 0;
	queryClient.setQueriesData<NotedList>(
		lists,
		(list) =>
			list && {
				...list,
				trades: list.trades.map((trade) =>
					// The answer of an older save can arrive after the answer of a newer one.
					trade.id === tradeId && (trade.annotationRevision ?? 0) < revision
						? { ...trade, notes, annotationRevision: revision }
						: trade,
				),
			},
	);
	for (const key of TRADE_DEPENDENT_KEYS) {
		const isRead =
			NOTE_DEPENDENT_KEYS.has(key) ||
			(key === QueryKey.Trades && isListLoading);
		void queryClient.invalidateQueries({
			queryKey: [key],
			refetchType: isRead ? "active" : "none",
		});
	}
}

export const invalidateAccountEntryQueries = (queryClient: QueryClient) =>
	invalidate(queryClient, ACCOUNT_ENTRY_DEPENDENT_KEYS);

export const invalidateRiskRuleQueries = (queryClient: QueryClient) =>
	invalidate(queryClient, [
		QueryKey.RiskRules,
		QueryKey.RuleContext,
		QueryKey.HomeToday,
		QueryKey.RuleCompliance,
		QueryKey.CalendarRuleBreaks,
		QueryKey.RuleInsights,
	]);

/** Every number with a day in it, after the account changed when its day ends. */
export const invalidateTradingDayQueries = (queryClient: QueryClient) =>
	invalidate(queryClient, [
		...TRADE_DEPENDENT_KEYS,
		QueryKey.ReviewPreferences,
		QueryKey.DayChangePreview,
		QueryKey.RiskRules,
	]);

export const invalidateImportQueries = (queryClient: QueryClient) =>
	invalidate(queryClient, [
		QueryKey.ImportBatches,
		QueryKey.ImportBatch,
		QueryKey.ImportUndo,
	]);

export const invalidateStrategyQueries = (queryClient: QueryClient) =>
	invalidate(queryClient, [
		QueryKey.Strategies,
		QueryKey.PlaybookCheck,
		QueryKey.StrategyPerformance,
		QueryKey.PerformanceInsights,
		QueryKey.AdvancedAnalytics,
	]);
