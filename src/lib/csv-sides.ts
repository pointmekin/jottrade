import { type CsvFormat, SideWord } from "./csv-format";

const KNOWN: Record<string, SideWord> = {
	buy: SideWord.Long,
	b: SideWord.Long,
	bot: SideWord.Long,
	bought: SideWord.Long,
	long: SideWord.Long,
	sell: SideWord.Short,
	s: SideWord.Short,
	sld: SideWord.Short,
	sold: SideWord.Short,
	short: SideWord.Short,
	"sell short": SideWord.Short,
};
const CANCELLED = /cancel|reject|expire|void|deleted|inactive/i;
const NOT_FILLED = /^(?:pending|working|new|submitted|accepted|placed)\b/i;

export const sideKey = (text: string) => text.trim().toLowerCase();

/** Undefined for a word that JotTrade does not know. It never guesses a side. */
export const sideOf = (
	text: string,
	format: Pick<CsvFormat, "sideWords">,
): SideWord | undefined =>
	KNOWN[sideKey(text)] ?? format.sideWords[sideKey(text)];

export const isCancelled = (status: string) => CANCELLED.test(status);
export const isNotFilled = (status: string) => NOT_FILLED.test(status.trim());

/** The words that the trader must explain. */
export const unknownSides = (words: string[]) => [
	...new Set(
		words.map(sideKey).filter((word) => !KNOWN[word] && !isCancelled(word)),
	),
];
