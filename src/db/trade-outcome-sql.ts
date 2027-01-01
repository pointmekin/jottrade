import { sql } from "drizzle-orm";
import { trades } from "@/db/schema";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import {
	BreakevenUnit,
	CENT_ROUNDING,
	TradeOutcome,
} from "@/lib/trade-outcome";

const riskInAccountCurrency = sql`case when ${trades.initialRiskAmount} > 0 and ${trades.initialRiskSnapshot}->>'accountCurrency' = coalesce(p.currency, ${DEFAULT_CURRENCY}) then ${trades.initialRiskAmount} end`;

/** The band of the account of the trade, in money. Null when it does not apply, and then the comparison is not true. */
const breakevenBand = sql`(select case p.breakeven_unit when ${BreakevenUnit.R} then p.breakeven_within * (${riskInAccountCurrency}) else p.breakeven_within end from portfolios p where p.id = ${trades.portfolioId})`;

/** Win, loss or breakeven of a closed trade. It is the rule of `outcomeOf` in src/lib/trade-outcome.ts. Change both together. */
export const tradeOutcome = sql<TradeOutcome>`case when abs(coalesce(${trades.netPnl}, 0) + coalesce(${trades.fees}, 0)) <= ${breakevenBand} + ${CENT_ROUNDING}::numeric * greatest(${trades.executionCount} - 1, 1) then ${TradeOutcome.Breakeven} when ${trades.netPnl} > 0 then ${TradeOutcome.Win} when ${trades.netPnl} < 0 then ${TradeOutcome.Loss} else ${TradeOutcome.Breakeven} end`;
