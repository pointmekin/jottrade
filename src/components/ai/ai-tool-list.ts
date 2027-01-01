/** The tools of `src/ai/server.ts`, for a trader. A test compares the names. */
export const AI_TOOLS = [
	{
		name: "list_accounts",
		asks: "Which accounts can you read?",
		gives:
			"The accounts that you chose, with the currency and the last broker sync.",
	},
	{
		name: "get_today",
		asks: "How much can I still lose today?",
		gives: "The result of the trading day, and what is left before each limit.",
	},
	{
		name: "get_open_risk",
		asks: "How much do I lose if each stop is hit?",
		gives: "Each open trade with its stop, its risk and its last price.",
	},
	{
		name: "check_trade",
		asks: "I want to buy 0.2 lots of EURUSD at 1.10 with a stop at 1.09. Does it fit my rules?",
		gives:
			"Each of your rules for a trade that you plan, and the risk together with your open trades of the symbol. It saves nothing.",
	},
	{
		name: "search_trades",
		asks: "Show my losing gold trades of last month.",
		gives: "The trades that match the filters of the Trades page.",
	},
	{
		name: "get_trade",
		asks: "Look at the largest one.",
		gives:
			"One trade with its plan, its fills, its result and its rule check. Also your note, if you turned on notes.",
	},
	{
		name: "get_performance",
		asks: "How did each strategy do this year?",
		gives:
			"The totals of a period, and the same by strategy, symbol, side, weekday and session.",
	},
	{
		name: "get_habits",
		asks: "Which habit costs me the most?",
		gives: "The habits of a period, and which ones stand out.",
	},
	{
		name: "get_rule_results",
		asks: "Which rule do I break most often?",
		gives: 'How often you kept or broke each rule, and what is "Not known".',
	},
];
