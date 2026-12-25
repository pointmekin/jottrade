import type { QueryClient } from "@tanstack/react-query";

export const QueryKey = {
	ImportBatches: "import-batches",
	ImportBatch: "import-batch",
	ImportUndo: "import-undo",
	BrokerConnections: "broker-connections",
	BrokerAutoSync: "broker-auto-sync",
	OpenPosition: "open-position",
	Accounts: "accounts",
	Onboarding: "onboarding",
	ReviewPeriod: "review-period",
	ReviewList: "review-list",
	ReviewQueue: "review-queue",
	TradeReviewAnnotation: "trade-review-annotation",
	ReviewPreferences: "review-preferences",
	DayChangePreview: "day-change-preview",
	AccountEntries: "cash-flows",
	Trades: "trades",
	TradeCounts: "trade-counts",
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
	RiskRules: "risk-rules",
	RuleContext: "rule-context",
	OpenRisk: "open-risk",
	HomeToday: "home-today",
	HomeTrades: "home-trades",
	RuleCompliance: "rule-compliance",
	RuleInsights: "rule-insights",
	StrategyPerformance: "strategy-performance",
	PlaybookCheck: "playbook-check",
	ExnessExportScript: "exness-export-script",
	AuthAccounts: "auth-accounts",
	AuthSessions: "auth-sessions",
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
	QueryKey.RuleCompliance,
	QueryKey.RuleInsights,
	QueryKey.Accounts,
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
