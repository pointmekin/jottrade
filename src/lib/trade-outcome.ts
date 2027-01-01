import Decimal from "decimal.js";
import { z } from "zod";
import type { FormatMoney } from "./currency";

export const TradeOutcome = {
	Win: "WIN",
	Loss: "LOSS",
	Breakeven: "BREAKEVEN",
} as const;

export type TradeOutcome = (typeof TradeOutcome)[keyof typeof TradeOutcome];

/** What the counts of wins and losses read from a closed trade. */
export type Counted = { netPnl: number; outcome: TradeOutcome };

export const BreakevenUnit = { Amount: "AMOUNT", R: "R" } as const;
export type BreakevenUnit = (typeof BreakevenUnit)[keyof typeof BreakevenUnit];

/** The breakeven setting of an account. Without `breakevenWithin`, it is off. */
export type BreakevenSetting = {
	breakevenWithin: string | null;
	breakevenUnit: BreakevenUnit;
};

const isNotNegative = (value: string) =>
	/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) && Number.isFinite(Number(value));

/** Zero is a band too: only a close at the entry price is in it. An empty text turns the setting off. */
export const breakevenWithinSchema = z
	.string()
	.trim()
	.refine(
		(value) => value === "" || isNotNegative(value),
		"Enter zero or a positive decimal number.",
	);

export const breakevenShape = {
	breakevenWithin: breakevenWithinSchema
		.nullable()
		.transform((value) => value || null)
		.optional(),
	breakevenUnit: z.enum(BreakevenUnit).optional(),
};

type Money = string | number | null | undefined;
type OutcomeFacts = {
	netPnl: Money;
	fees?: Money;
	initialRiskAmount?: Money;
	riskCurrency?: string | null;
	executionCount?: number;
};

// The numeric columns of PostgreSQL are exact, so the edge of the band must be exact here too.
const Exact = Decimal.clone({ precision: 100 });

/** Each exit rounds its net P&L to cents, but the fees are not rounded, so net P&L + fees can miss the real result by this much for each exit. */
export const CENT_ROUNDING = "0.005";

/** The row has the number of fills, not of exits. The first fill is an entry, so the exits are never more than the others. An extra entry only widens the edge by half a cent. */
const roundingOf = ({ executionCount = 0 }: OutcomeFacts) =>
	new Exact(CENT_ROUNDING).times(Math.max(executionCount - 1, 1));

/** The band in money. Null when it is off, or in R for a trade without a known risk in the account currency. */
function bandOf(
	{ initialRiskAmount, riskCurrency }: OutcomeFacts,
	{
		breakevenWithin,
		breakevenUnit,
		currency,
	}: BreakevenSetting & { currency: string },
) {
	if (breakevenWithin === null) return null;
	if (breakevenUnit === BreakevenUnit.Amount) return new Exact(breakevenWithin);
	const risk = new Exact(initialRiskAmount ?? 0);
	if (riskCurrency !== currency || !risk.gt(0)) return null;
	return risk.times(breakevenWithin);
}

/**
 * Win, loss or breakeven: the one rule. `tradeOutcome` in
 * src/db/trade-outcome-sql.ts is the same in SQL, and a test compares the two.
 */
export function outcomeOf(
	trade: OutcomeFacts,
	account?: BreakevenSetting & { currency: string },
): TradeOutcome {
	const net = new Exact(trade.netPnl ?? 0);
	const band = account ? bandOf(trade, account) : null;
	if (
		band &&
		net
			.plus(trade.fees ?? 0)
			.abs()
			.lte(band.plus(roundingOf(trade)))
	)
		return TradeOutcome.Breakeven;
	if (net.isZero()) return TradeOutcome.Breakeven;
	return net.gt(0) ? TradeOutcome.Win : TradeOutcome.Loss;
}

/** "$5.00" or "0.1R". Null when the setting is off. */
export function breakevenText(
	{
		breakevenWithin,
		breakevenUnit,
		currency,
	}: BreakevenSetting & { currency: string },
	formatMoney: FormatMoney,
) {
	if (breakevenWithin === null) return null;
	return breakevenUnit === BreakevenUnit.R
		? `${Number(breakevenWithin)}R`
		: formatMoney(Number(breakevenWithin), currency);
}

/** What a page says about its counts. Null when no account of the page has the setting. */
export function breakevenNote(
	accounts: (BreakevenSetting & { currency: string })[],
	formatMoney: FormatMoney,
) {
	const bands = new Set(
		accounts.map((account) => breakevenText(account, formatMoney)),
	);
	const [band] = bands;
	if (bands.size === 0 || (bands.size === 1 && band === null)) return null;
	const rule =
		bands.size === 1
			? `A result within ${band} before fees counts as breakeven.`
			: "Each account has its own range for a breakeven trade.";
	return `${rule} Net P&L, the average trade and the profit factor still count its fees.`;
}
