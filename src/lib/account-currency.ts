import { BROKER_INFO, type Broker } from "./broker";
import { resolveInstrumentSpec } from "./instruments";
import { plural } from "./risk-rule-format";

/** What an account holds in its currency. */
export type CurrencyUse = {
	currency: string;
	trades: number;
	/** Trades that a restore can bring back with their amounts. */
	deletedTrades: number;
	deposits: number;
	/** Withdrawals and adjustments. */
	otherEntries: number;
	hasLimits: boolean;
	hasBreakevenAmount: boolean;
	hasRuleAmounts: boolean;
	broker: Broker | null;
	/** Null without a connection, or before the first sync. */
	brokerCurrency: string | null;
	/** Trades with an amount that JotTrade calculated in another currency than the one asked for. */
	calculatedTrades: number;
};

const joined = (parts: string[]) =>
	parts.length > 1
		? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`
		: (parts[0] ?? "");

/** "3 trades, 2 deposits and prop challenge limits". Empty when the account holds no amount. */
export const amountsText = (use: CurrencyUse) =>
	joined(
		[
			use.trades > 0 && plural(use.trades, "trade"),
			use.deletedTrades > 0 &&
				`${plural(use.deletedTrades, "trade")} in Deleted trades`,
			use.deposits > 0 && plural(use.deposits, "deposit"),
			use.otherEntries > 0 &&
				`${use.otherEntries} other account ${use.otherEntries === 1 ? "entry" : "entries"}`,
			use.hasLimits && "prop challenge limits",
			use.hasBreakevenAmount && "a breakeven amount",
			use.hasRuleAmounts && "trading rules with an amount",
		].filter((part) => part !== false),
	);

export const isCurrencyFixed = (use: CurrencyUse) =>
	use.broker !== null || amountsText(use) !== "";

/** Why the currency is fixed, and what to do. */
export function fixedCurrencyText(use: CurrencyUse) {
	const { broker, brokerCurrency, currency } = use;
	if (!broker)
		return `This account has ${amountsText(use)} in ${currency}, so its currency is fixed. For another currency, make a new account.`;
	const { name } = BROKER_INFO[broker];
	if (!brokerCurrency)
		return `This account syncs with ${name}, and JotTrade does not know the currency there yet. Sync the account first, or disconnect it.`;
	return `This account syncs with ${name} in ${brokerCurrency}, so it can only be in ${brokerCurrency}.`;
}

/** The currency that a trader can give to the amounts. Null is a free choice. */
export const onlyCurrency = (use: CurrencyUse) =>
	use.broker ? use.brokerCurrency : null;

/** Why the account cannot change to `to`. Null when it can. */
export function currencyProblem(
	use: CurrencyUse,
	to: string,
	isRename: boolean,
): string | null {
	if (use.broker && use.brokerCurrency !== to) return fixedCurrencyText(use);
	if (!amountsText(use)) return null;
	// A broker vouches for the currency of its account, so a set back needs no confirmation.
	if (!isRename && !use.broker) return fixedCurrencyText(use);
	if (use.calculatedTrades === 0) return null;
	const reason = `JotTrade calculated or converted the result or the risk of ${plural(use.calculatedTrades, "trade")} in ${use.currency}, so these amounts are not in ${to}.`;
	return use.broker ? reason : `${reason} For ${to}, make a new account.`;
}

/**
 * For a result with no record of its currency. JotTrade calculated it in the quote
 * currency, or converted it when the account was in the base currency.
 */
export function canBeIn(symbol: string, from: string, to: string) {
	const { baseCurrency, quoteCurrency } = resolveInstrumentSpec(symbol);
	if (!quoteCurrency) return true;
	return quoteCurrency === to && baseCurrency !== from;
}
