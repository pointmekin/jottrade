/** The tools of `src/ai/server.ts`, for a trader. A test compares the names. */
export const AI_TOOLS = [
	{
		name: "list_accounts",
		gives: "The accounts you shared, with currency and last broker sync",
	},
	{
		name: "get_today",
		gives: "Today's result and how much room is left under each limit",
	},
	{
		name: "get_open_risk",
		gives: "Every open trade with its stop, risk and last price",
	},
	{
		name: "check_trade",
		gives: "A trade you're planning, checked against your rules",
	},
	{
		name: "search_trades",
		gives: "Trades by symbol, strategy, date, result and more",
	},
	{
		name: "get_trade",
		gives:
			"One trade in full: plan, fills, result, rule check, and your note if you shared notes",
	},
	{
		name: "get_performance",
		gives:
			"Win rate, profit factor and results by strategy, symbol, side, weekday and session",
	},
	{
		name: "get_habits",
		gives: "What your mistakes and habits cost, and which ones stand out",
	},
	{
		name: "get_rule_results",
		gives: "How often you kept or broke each rule",
	},
];
