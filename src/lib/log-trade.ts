import { toDateTimeLocalValue } from "@/lib/date";
import { TRADE_SIDE_LABEL, TradeSide } from "@/lib/trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import {
	calculateInitialRisk,
	isPositive,
	isStopOnLossSide,
	needsExternalRate,
	resolveRiskInstrument,
} from "@/lib/trade-risk";

export const isOnToday = (value: string) =>
	value.slice(0, 10) === toDateTimeLocalValue(new Date()).slice(0, 10);

/** The check of a close reads these fields together, so a correction in one clears the error of another. */
export const CLOSE_RULES: Partial<
	Record<keyof TradeCaptureValues, { deps: (keyof TradeCaptureValues)[] }>
> = {
	entryDate: { deps: ["exitDate"] },
	exitDate: { deps: ["exitPrice"] },
	exitPrice: { deps: ["exitDate"] },
};

/** "shares": the word after a size, from the contract in the form. */
export const unitOf = ({
	symbol,
	market,
	sizeUnit,
}: Pick<TradeCaptureValues, "symbol" | "market" | "sizeUnit">) =>
	resolveRiskInstrument(symbol, undefined, undefined, {
		market,
		sizeUnit,
	}).spec.quantityUnit.toLowerCase();

const MOST_DECIMALS = 12;

export function stopSideError(values: TradeCaptureValues): string | null {
	const { side, entryPrice, initialStopPrice } = values;
	if (!isPositive(Number(entryPrice)) || !isPositive(Number(initialStopPrice)))
		return null;
	if (isStopOnLossSide(side, entryPrice, initialStopPrice ?? "")) return null;
	const entry = Number(entryPrice).toLocaleString("en-US", {
		minimumFractionDigits: Math.min(
			entryPrice.split(".")[1]?.length ?? 0,
			MOST_DECIMALS,
		),
		maximumFractionDigits: MOST_DECIMALS,
	});
	const place = side === TradeSide.Long ? "below" : "above";
	return `A ${TRADE_SIDE_LABEL[side].toLowerCase()} needs its stop ${place} ${entry}.`;
}

/** The rate shows when the symbol needs it, or when it holds a value to correct or clear. */
export const isEntryRateShown = (
	values: TradeCaptureValues,
	currency: string,
) =>
	Boolean(values.entryQuoteToAccountRate) ||
	needsExternalRate(values.symbol, values.confirmedUnitQuoteCurrency, currency);

/** The names in the title of the fold, so nothing inside is a surprise. */
export function moreTitle(
	values: TradeCaptureValues,
	currency: string,
	isClosed: boolean,
) {
	const names = [
		isEntryRateShown(values, currency) && "FX rate",
		"balance",
		!isClosed && "fees",
		"tags",
		"confidence",
	].filter((name) => name !== false);
	const text = `${names.join(", ")} and note`;
	return text.charAt(0).toUpperCase() + text.slice(1);
}

export function planOf(values: TradeCaptureValues, accountCurrency: string) {
	try {
		return calculateInitialRisk({ ...values, accountCurrency });
	} catch {
		return null;
	}
}

/** The initial risk in account money, or null when it is unknown. */
export function plannedRiskOf(values: TradeCaptureValues, currency: string) {
	const amount = planOf(values, currency)?.initialRiskAmount;
	return amount ? Number(amount) : null;
}
