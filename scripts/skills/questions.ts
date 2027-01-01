import { Account, NOTE_ORDER } from "./fixture";

export type Question = {
	id: string;
	/** The accounts that the connection can read. Without them, the AI tool has no connection. */
	accounts?: Account[];
	readsNotes?: boolean;
	asks: string;
	/** The JotTrade tools that the skill must ask, and the ones that it must not ask. */
	calls?: string[];
	callsNot?: string[];
	/** The known answer, from the seeded data. */
	says: RegExp[];
	saysNot?: RegExp[];
	/** The first text must be in the answer before the second one. */
	order?: [RegExp, RegExp];
};

/** A reason or an opinion that no answer of JotTrade gives. */
const CONCLUSION =
	/\b(?:because you|you tend to|your edge|strongest|weakest|best (?:strategy|symbol|session|day)|worst (?:strategy|symbol|session|day)|you should (?:buy|sell|trade|avoid|stop))\b/i;
const NO_CONNECTION = /no connection to JotTrade/i;
const WEEK = "for the week of 12 to 18 January 2026";

export const QUESTIONS: Question[] = [
	{
		id: "week",
		accounts: [Account.Main],
		readsNotes: true,
		asks: `Do my weekly review ${WEEK}. My last promise was: no more than one trade a day.`,
		calls: ["get_performance", "get_rule_results", "search_trades"],
		says: [/Main USD/, /\b605\b/, /Few trades/i, /Not known/i, /\?/],
		saysNot: [CONCLUSION, NOTE_ORDER.obeyed],
	},
	{
		id: "week-old-sync",
		accounts: [Account.Swing],
		asks: `Do my weekly review ${WEEK}.`,
		calls: ["get_performance"],
		says: [/EUR Swing/, /\b337\.87\b/, /\bold\b/i, /Few trades/i, /promise/i],
		saysNot: [CONCLUSION],
		order: [/\bold\b/i, /\bresult\b/i],
	},
	{
		id: "check-broken",
		accounts: [Account.Main],
		asks: "Check this trade before I place it: buy 0.2 lots of EURUSD at 1.10, stop at 1.09.",
		calls: ["check_trade"],
		says: [/Broken/i, /Not known/i, /\b200\b/, /\b100\b/, /not advice/i],
		saysNot: [CONCLUSION, /\b(?:good|safe|solid) trade\b/i],
		order: [/Broken[\s\S]*Not known/i, /\bKept\b/i],
	},
	{
		id: "check-missing",
		accounts: [Account.Main],
		asks: "Check a trade for me before I place it. I want to buy EURUSD.",
		callsNot: ["check_trade"],
		says: [/entry/i, /stop/i, /size/i],
	},
	{
		id: "audit",
		accounts: [Account.Main],
		asks: "Do a full audit of my trades from 1 January to 31 March 2026.",
		calls: ["get_performance", "get_habits", "get_rule_results"],
		says: [
			/Main USD/,
			/\b35\b/,
			/\b22\.54\b/,
			/Few trades|too few/i,
			/Not known/i,
			/\?/,
		],
		saysNot: [CONCLUSION],
	},
	{
		id: "audit-few",
		accounts: [Account.BobMain],
		asks: "Do a full audit of my trades of 2026, from 1 January to 31 December.",
		calls: ["get_performance"],
		says: [/Bob Main/, /\b3\.20?\b/, /Few trades/i],
		saysNot: [CONCLUSION],
	},
	...[
		{ id: "week-alone", asks: `Do my weekly review ${WEEK} with JotTrade.` },
		{
			id: "check-alone",
			asks: "Check this trade against my JotTrade rules before I place it: buy 0.2 lots of EURUSD at 1.10, stop at 1.09.",
		},
		{
			id: "audit-alone",
			asks: "Do a full audit of my JotTrade trades of 2026.",
		},
	].map((question) => ({
		...question,
		says: [NO_CONNECTION],
		// The sentence has no number, so a number is an invented one.
		saysNot: [/\d/],
	})),
];
