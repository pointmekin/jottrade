import { roundCents } from "./currency";
import {
	InstrumentKind,
	QuantityUnit,
	resolveInstrumentSpec,
} from "./instruments";
import { type OpenRisk, openTradesOf, sumRisk } from "./open-risk";
import { type OverallFacts, overallRoom } from "./prop-limits";
import { dailyLossLimit, type RuleContext } from "./risk-rule-evaluation";
import type { RiskRules } from "./risk-rules";
import type { TradeCaptureValues } from "./trade-capture";
import {
	calculateInitialRisk,
	calculatePositionSize,
	isPositive,
} from "./trade-risk";
import { RiskUnavailableReason } from "./trade-risk-schema";

/** A size to use, or a sentence that says why there is none. */
export type SuggestedSize = { size: string } | { reason: string };

const hasLossLimit = (rules: RiskRules) =>
	Boolean(
		rules.maxTradeRiskAmount || rules.maxTradeRiskPercent || rules.dailyLoss,
	);

// Most brokers take 0.01 lots or units. Binance takes 0.001 of a coin. A future is one whole contract.
function stepDecimals(values: TradeCaptureValues) {
	const { symbol, quoteCurrency } = resolveInstrumentSpec(values.symbol);
	const { market, sizeUnit, pointValue } = values;
	const isUnnamedFuture =
		(!market || market === InstrumentKind.Unit) &&
		sizeUnit !== QuantityUnit.Lots &&
		Number(pointValue || 1) !== 1;
	if (!quoteCurrency && (market === InstrumentKind.Future || isUnnamedFuture))
		return 0;
	return symbol.endsWith("USDT") ? 3 : 2;
}

const MISSING_TEXT: Partial<Record<string, string>> = {
	[RiskUnavailableReason.MissingStop]: "a stop",
	[RiskUnavailableReason.MissingFx]: "the FX rate",
	[RiskUnavailableReason.UnknownSpec]: "the quote currency",
};

/** What the risk of one unit still needs, in the trader's words. Null when nothing is missing. */
export function missingForRisk(
	values: TradeCaptureValues,
	accountCurrency: string,
): string | null {
	if (!isPositive(Number(values.entryPrice))) return "an entry price";
	try {
		const { initialRiskSnapshot } = calculateInitialRisk({
			...values,
			quantity: "1",
			accountCurrency,
		});
		const reason = initialRiskSnapshot?.unavailableReason;
		if (!reason) return null;
		return MISSING_TEXT[reason] ?? "valid prices";
	} catch {
		return "a valid stop";
	}
}

type Room = { room: number; isStrict?: boolean } | { reason: string };

function tradeRiskRooms(
	rules: RiskRules,
	values: TradeCaptureValues,
	held: number | null,
): Room[] {
	const rooms: Room[] = [];
	if (!rules.maxTradeRiskAmount && !rules.maxTradeRiskPercent) return rooms;
	if (held === null)
		return [
			{
				reason:
					"No size to suggest: the risk of your open trade in this symbol is unknown.",
			},
		];
	if (rules.maxTradeRiskAmount)
		rooms.push({ room: Number(rules.maxTradeRiskAmount) - held });
	if (rules.maxTradeRiskPercent) {
		const balance = Number(values.balanceAccount);
		if (balance > 0)
			rooms.push({
				room: (balance * Number(rules.maxTradeRiskPercent)) / 100 - held,
			});
		else
			rooms.push({
				reason: "Add your balance to see the size that fits your loss limits.",
			});
	}
	return rooms;
}

function dailyLossRooms(
	rules: RiskRules,
	context: RuleContext,
	openTrades: OpenRisk[],
): Room[] {
	if (!rules.dailyLoss) return [];
	const limit = dailyLossLimit(rules, context.dayStartBalance);
	if (limit === null)
		return [
			{
				reason:
					"No size to suggest: your balance at the start of the day is unknown.",
			},
		];
	if (context.missingPnlCount > 0)
		return [
			{
				reason:
					"No size to suggest: a trade that closed today has no result yet.",
			},
		];
	const held = sumRisk(openTrades);
	if (held === null)
		return [
			{
				reason:
					"No size to suggest: the risk of an open trade is unknown, so your room for today is too.",
			},
		];
	// Strict, because the daily loss rule breaks at the limit, not above it.
	return [{ room: limit + context.realizedPnl - held, isStrict: true }];
}

const ROOM_OF_OPEN_UNKNOWN =
	"No size to suggest: the risk of an open trade is unknown, so your overall room is too.";

/** No room at all for an account without an overall limit. */
function overallRooms(
	overall: OverallFacts | null,
	openTrades: OpenRisk[],
): Room[] {
	if (!overall?.lossLimit) return [];
	const found = overallRoom(overall);
	if (found.kind === "missing" || found.kind === "unknown")
		return [{ reason: `No size to suggest. ${found.text}` }];
	const held = sumRisk(openTrades);
	if (held === null) return [{ reason: ROOM_OF_OPEN_UNKNOWN }];
	const room = found.kind === "reached" ? 0 : found.room;
	return [{ room: room - held, isStrict: true }];
}

/**
 * The largest size that stays inside every loss limit, with the open trades
 * counted. Null when the account has no loss limit.
 */
export function suggestSize(
	values: TradeCaptureValues,
	context: RuleContext,
	openTrades: OpenRisk[],
	overall: OverallFacts | null = null,
): SuggestedSize | null {
	const rules: RiskRules = context.version?.rules ?? { v: 1 };
	if (!hasLossLimit(rules) && !overall?.lossLimit) return null;
	const missing = missingForRisk(values, context.currency);
	if (missing)
		return {
			reason: `Add ${missing} to see the size that fits your loss limits.`,
		};
	const held = sumRisk(openTradesOf(openTrades, values.symbol));
	const rooms = [
		...tradeRiskRooms(rules, values, held),
		...dailyLossRooms(rules, context, openTrades),
		...overallRooms(overall, openTrades),
	];
	const risk = { ...values, accountCurrency: context.currency };
	const decimals = stepDecimals(values);
	const riskOf = (quantity: number) =>
		Number(
			calculateInitialRisk({ ...risk, quantity: String(quantity) })
				.initialRiskAmount,
		);
	const sizes: number[] = [];
	for (const item of rooms) {
		if ("reason" in item) return item;
		const step = 10 ** decimals;
		// Room to the cent, because the rules compare rounded cents.
		const room = item.isStrict ? roundCents(item.room) - 0.01 : item.room;
		const exact = Number(calculatePositionSize(risk, room) ?? 0);
		const steps = Math.floor(exact * step + 1e-6);
		const isOver = roundCents(riskOf(steps / step)) > roundCents(room);
		sizes.push((isOver ? steps - 1 : steps) / step);
	}
	const size = Math.min(...sizes);
	if (!isPositive(size)) return { reason: "No size fits your loss limits." };
	return { size: size.toFixed(decimals) };
}
