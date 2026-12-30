import type { FormatMoney } from "./currency";
import { resolveInstrumentSpec } from "./instruments";
import { formatQuantity } from "./position";
import { TRADE_SIDE_LABEL, type TradeSide } from "./trade";
import {
	calculateInitialRisk,
	isPositive,
	isStopOnLossSide,
} from "./trade-risk";
import {
	type InitialRiskSnapshot,
	pointValueOf,
	SpecSource,
} from "./trade-risk-schema";

type StoredOpenTrade = {
	id: number;
	symbol: string;
	side: TradeSide;
	entryDate: Date;
	entryPrice: string | null;
	quantity: string | null;
	closedQuantity: string | null;
	initialStopPrice: string | null;
	managementStopPrice: string | null;
	initialRiskSnapshot: InitialRiskSnapshot | null;
};

/** What an open trade still loses if its current stop is hit. A null risk is unknown, never zero. */
export type OpenRisk = {
	id: number;
	symbol: string;
	side: TradeSide;
	entryDate: string;
	quantity: number;
	risk: number | null;
	/** "shares": the word after the size. */
	unit: string;
};

const roundQuantity = (value: number) => Number(value.toFixed(8));

export function toOpenRisk(
	trade: StoredOpenTrade,
	accountCurrency: string,
): OpenRisk {
	const quantity = roundQuantity(
		Number(trade.quantity ?? 0) - Number(trade.closedQuantity ?? 0),
	);
	return {
		id: trade.id,
		symbol: trade.symbol,
		side: trade.side,
		entryDate: trade.entryDate.toISOString(),
		quantity,
		risk: currentRisk(trade, quantity, accountCurrency),
		unit: (
			trade.initialRiskSnapshot ?? resolveInstrumentSpec(trade.symbol)
		).quantityUnit.toLowerCase(),
	};
}

function currentRisk(
	trade: StoredOpenTrade,
	quantity: number,
	accountCurrency: string,
) {
	const entryPrice = trade.entryPrice ?? "";
	const stop = trade.managementStopPrice ?? trade.initialStopPrice;
	if (!stop || !isPositive(Number(entryPrice)) || !isPositive(quantity))
		return null;
	if (!isStopOnLossSide(trade.side, entryPrice, stop)) return 0;
	const snapshot = trade.initialRiskSnapshot;
	const isUnitConfirmed = snapshot?.specSource === SpecSource.ConfirmedUnits;
	const plan = calculateInitialRisk({
		symbol: trade.symbol,
		side: trade.side,
		entryPrice,
		quantity: String(quantity),
		entryDate: trade.entryDate.toISOString(),
		initialStopPrice: stop,
		entryQuoteToAccountRate: snapshot?.quoteToAccountRate ?? "",
		confirmedUnitQuoteCurrency: isUnitConfirmed
			? (snapshot.quoteCurrency ?? "")
			: "",
		pointValue: snapshot ? pointValueOf(snapshot) : undefined,
		accountCurrency,
	});
	return plan.initialRiskAmount === null
		? null
		: Number(plan.initialRiskAmount);
}

/** The sum of the risks, or null when one of them is unknown. */
export function sumRisk(trades: OpenRisk[]): number | null {
	let total = 0;
	for (const trade of trades) {
		if (trade.risk === null) return null;
		total += trade.risk;
	}
	return total;
}

export function openTradesOf(trades: OpenRisk[], symbol: string) {
	const key = resolveInstrumentSpec(symbol).symbol;
	if (!key) return [];
	return trades.filter(
		(trade) => resolveInstrumentSpec(trade.symbol).symbol === key,
	);
}

type NewTrade = {
	side: TradeSide;
	quantity: string;
	risk: number | null;
	unit: string;
};

/** "open long from 20:58" for one trade, "2 open longs" for more. */
function openText(open: OpenRisk[], openedAt: (iso: string) => string) {
	const [first] = open;
	const isOneSide = open.every((item) => item.side === first.side);
	const name = isOneSide ? TRADE_SIDE_LABEL[first.side].toLowerCase() : "trade";
	if (open.length === 1)
		return `open ${name} from ${openedAt(first.entryDate)}`;
	return `${open.length} open ${name}s`;
}

/** "Adds to your open long. Together 0.28 lots, $233.80 at risk." */
export function togetherText(
	open: OpenRisk[],
	trade: NewTrade,
	currency: string,
	openedAt: (iso: string) => string,
	formatMoney: FormatMoney,
): string | null {
	if (!open.length) return null;
	const isSameSide = open.every((item) => item.side === trade.side);
	const article = open.length === 1 ? "an " : "";
	const lead = isSameSide ? "Adds to your " : `You already have ${article}`;
	const start = `${lead}${openText(open, openedAt)}.`;
	const held = sumRisk(open);
	if (held === null)
		return `${start} The risk together is unknown, because an open trade has no known risk.`;
	if (trade.risk === null) return start;
	const risk = `${formatMoney(held + trade.risk, currency)} at risk`;
	if (!isSameSide)
		return `${start} If ${open.length === 1 ? "both" : "all"} stop out, ${risk}.`;
	const size = roundQuantity(
		open.reduce((sum, item) => sum + item.quantity, 0) + Number(trade.quantity),
	);
	return `${start} Together ${formatQuantity(size)} ${trade.unit}, ${risk}.`;
}
