import type { InsightTrade } from "@/lib/insight-groups";
import { TradeStatus } from "@/lib/trade";
import { counted } from "./trade-fixtures";

/** A closed trade that is held for 30 minutes. */
export const insightTrade = (
	id: number,
	entryISO: string,
	netPnl: number,
	patch: Partial<InsightTrade> = {},
): InsightTrade => {
	const entryDate = new Date(entryISO);
	return {
		id,
		status: TradeStatus.Closed,
		entryDate,
		exitDate: new Date(entryDate.getTime() + 30 * 60_000),
		...counted(netPnl),
		r: null,
		...patch,
	};
};
