import { TradeStatus } from "./trade";

export const CloseError = {
	Price: "Enter the exit price to close the trade.",
	Time: "Enter the time you closed the trade.",
	TimeKept:
		"A closed trade keeps its exit time. Enter the corrected time instead.",
	ExitBeforeEntry: "A trade cannot close before it opened.",
	EntryAfterExit: "A trade cannot open after it closed.",
} as const;

export type CloseIssue = {
	field: "entryDate" | "exitDate" | "exitPrice";
	message: (typeof CloseError)[keyof typeof CloseError];
};
type CloseFacts = {
	entryDate: string;
	exitDate?: string | null;
	exitPrice?: string | null;
	status?: TradeStatus | null;
};

export const isExitBeforeEntry = ({
	entryDate,
	exitDate,
}: Pick<CloseFacts, "entryDate" | "exitDate">) =>
	Boolean(exitDate) && Date.parse(exitDate ?? "") < Date.parse(entryDate);

/** A close needs a price and a time. A time alone never closes a trade. */
export function newCloseIssues(facts: CloseFacts): CloseIssue[] {
	const { exitDate, exitPrice, status } = facts;
	const isClosing = status === TradeStatus.Closed || Boolean(exitPrice);
	const issues: CloseIssue[] = [];
	if (!exitPrice && (isClosing || exitDate))
		issues.push({ field: "exitPrice", message: CloseError.Price });
	if (isClosing && !exitDate)
		issues.push({ field: "exitDate", message: CloseError.Time });
	if (isExitBeforeEntry(facts))
		issues.push({ field: "exitDate", message: CloseError.ExitBeforeEntry });
	return issues;
}
