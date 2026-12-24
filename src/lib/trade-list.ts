import { type JournalSearch, journalSearchSchema } from "./journal-search";

/** The search params of the list that a trade was opened from. Empty for a direct link. */
export type TradeListSearch = Partial<JournalSearch>;

const LIST_KEYS = journalSearchSchema.omit({ intent: true }).keyof().options;

/** The list of the search params, or null when the trade was not opened from a list. */
export function tradeListOf(search: TradeListSearch): JournalSearch | null {
	if (LIST_KEYS.every((key) => search[key] === undefined)) return null;
	const parsed = journalSearchSchema.safeParse(search);
	return parsed.success ? parsed.data : null;
}

/** Without the intent, because a trade page must not open the Log trade panel again on the way back. */
export const toTradeListSearch = (
	search: TradeListSearch,
): TradeListSearch => ({ ...search, intent: undefined });
