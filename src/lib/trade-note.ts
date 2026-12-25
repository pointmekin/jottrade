// A file import writes this at the start of the notes. The stored text must stay:
// `storedTicket` reads the ticket of an older import from it.
const IMPORT_TEXT =
	/^Ticket: ([^|\n]+) \| Reason: (stop[ _]out|stop[ _]loss|take[ _]profit|\S+)\s*/i;

const CLOSED_BY: Record<string, string> = {
	user: "closed by you",
	tp: "closed at the target",
	take_profit: "closed at the target",
	sl: "closed at the stop",
	stop_loss: "closed at the stop",
	so: "closed by a stop out",
	stop_out: "closed by a stop out",
};

const CLOSED_LEVEL: Record<string, "stop" | "target"> = {
	tp: "target",
	take_profit: "target",
	sl: "stop",
	stop_loss: "stop",
};

/** The order that closed the trade, when the import says so. */
export function closedAtLevel(notes: string | null | undefined) {
	const reason = IMPORT_TEXT.exec(notes?.trim() ?? "")?.[2];
	return reason
		? CLOSED_LEVEL[reason.toLowerCase().replace(" ", "_")]
		: undefined;
}

/** The text of an import apart from the words of the trader. */
export function splitNote(notes: string) {
	const match = IMPORT_TEXT.exec(notes);
	if (!match) return { importText: "", words: notes, source: null };
	const reason = match[2].toLowerCase().replace(" ", "_");
	const closedBy =
		reason === "n/a" ? null : (CLOSED_BY[reason] ?? `reason: ${match[2]}`);
	return {
		importText: match[0].trimEnd(),
		words: notes.slice(match[0].length),
		/** "Ticket 2285910924, closed by you" */
		source: [`Ticket ${match[1].trim()}`, closedBy].filter(Boolean).join(", "),
	};
}

/** The stored note again, after the trader changed their words. */
export function joinNote(importText: string, words: string) {
	if (!importText) return words;
	return words ? `${importText}\n\n${words}` : importText;
}

/** The words of the trader, without the text of an import. Null when there are none. */
export const traderNote = (notes: string | null | undefined) =>
	splitNote(notes?.trim() ?? "").words || null;
