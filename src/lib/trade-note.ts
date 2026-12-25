// A file import writes this at the start of the notes. The stored text must stay:
// `storedTicket` reads the ticket of an older import from it.
const IMPORT_TEXT =
	/^Ticket: [^|\n]+ \| Reason: (?:stop[ _]out|stop[ _]loss|take[ _]profit|\S+)\s*/i;

/** The words of the trader, without the text of an import. Null when there are none. */
export const traderNote = (notes: string | null | undefined) =>
	notes?.trim().replace(IMPORT_TEXT, "") || null;
