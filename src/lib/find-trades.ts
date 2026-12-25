import { z } from "zod";
import { accountScopeSchema } from "./account-scope";
import type { Trade } from "./trade";

/** Longer text is not a search, for example a dictated paragraph. */
export const FIND_TEXT_LIMIT = 100;
/** Rows of each kind: open trades, then the other trades. */
export const FIND_ROW_LIMIT = 5;
export const FIND_SYMBOL_LIMIT = 3;
const EXCERPT_LENGTH = 160;
/** Characters kept before the match, so a cut row still shows the match on a phone. */
const EXCERPT_LEAD = 12;

export const findTradesSchema = z.object({
	portfolioId: accountScopeSchema,
	text: z.string().trim().min(1).max(FIND_TEXT_LIMIT),
});

/** The words that explain why a trade is in the results. */
export type FindContext = { text: string; isNote: boolean; isMatch: boolean };

export type FoundTrade = Pick<
	Trade,
	"id" | "symbol" | "side" | "status" | "entryDate" | "exitDate" | "netPnl"
> & {
	portfolioId: number;
	realizedR: number | null;
	context: FindContext | null;
	/** The last price of an open trade, when the broker gives one. */
	open: { price: string | null; floatingResult: string | null } | null;
};

export type FoundSymbol = { symbol: string; count: number };

export type FoundTrades = {
	trades: FoundTrade[];
	symbols: FoundSymbol[];
	hasMore: boolean;
};

/** The names of the rows in the panel. */
export const RETRY_ROW = "retry";
export const tradeRow = (id: number) => `trade:${id}`;

export const findWords = (text: string) => [
	...new Set(text.trim().toLowerCase().split(/\s+/).filter(Boolean)),
];

/** A name that a trader uses and a symbol does not hold. */
const SYMBOL_OF_NAME = new Map([["gold", "xau"]]);

/** What to look for in a symbol: the text, and the code of an instrument with that name. */
export function symbolTexts(text: string) {
	const code = SYMBOL_OF_NAME.get(text.trim().toLowerCase());
	return code ? [text, code] : [text];
}

function firstMatch(text: string, words: string[]) {
	const lower = text.toLowerCase();
	const found = words
		.map((word) => lower.indexOf(word))
		.filter((index) => index >= 0);
	return found.length ? Math.min(...found) : -1;
}

/** A Thai vowel or tone mark cannot stand without its consonant. */
function characterStart(text: string, index: number) {
	let start = index;
	while (start > 0 && /[\p{M}\uDC00-\uDFFF]/u.test(text.charAt(start))) start--;
	return start;
}

function excerpt(text: string, matchIndex: number) {
	if (matchIndex <= EXCERPT_LEAD * 2) return text.slice(0, EXCERPT_LENGTH);
	const start = characterStart(text, matchIndex - EXCERPT_LEAD);
	return `…${text.slice(start, start + EXCERPT_LENGTH)}`;
}

/** The matching part of the note, else the matching strategy, else the start of the note. */
export function findContext(
	notes: string | null,
	strategy: string | null,
	words: string[],
): FindContext | null {
	const note = notes?.replaceAll(/\s+/g, " ").trim() ?? "";
	const inNote = firstMatch(note, words);
	if (inNote >= 0)
		return { text: excerpt(note, inNote), isNote: true, isMatch: true };
	if (strategy && firstMatch(strategy, words) >= 0)
		return { text: strategy, isNote: false, isMatch: true };
	return note ? { text: excerpt(note, 0), isNote: true, isMatch: false } : null;
}
