import type { OutcomeRecord } from "@/lib/analytics";
import { TradeStatus } from "@/lib/trade";
import { outcomeOf } from "@/lib/trade-outcome";

/** A result of an account with the breakeven setting off. */
export const counted = (netPnl: number) => ({
	netPnl,
	outcome: outcomeOf({ netPnl }),
});

export const closedTrade = (
	entryISO: string,
	exitISO: string | null,
	netPnl: number,
): OutcomeRecord => ({
	status: TradeStatus.Closed,
	entryDate: new Date(entryISO),
	exitDate: exitISO ? new Date(exitISO) : null,
	...counted(netPnl),
});
