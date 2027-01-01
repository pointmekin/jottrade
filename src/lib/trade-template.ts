import { z } from "zod";
import { InstrumentKind } from "./instruments";
import { TRADE_SIDE_LABEL, type Trade, TradeSide } from "./trade";
import type { TradeCaptureValues } from "./trade-capture";
import { tradeDraftValuesSchema } from "./trade-draft";
import { SpecSource } from "./trade-risk-schema";
import { savedMarket, savedPointValue, savedUnitQuote } from "./trade-update";

export const TRADE_TEMPLATE_LIMIT = 50;
export const TRADE_TEMPLATE_NAME_MAX_LENGTH = 60;

export const tradeTemplateNameSchema = z
	.string()
	.trim()
	.min(1, "Enter a name.")
	.max(
		TRADE_TEMPLATE_NAME_MAX_LENGTH,
		`Use ${TRADE_TEMPLATE_NAME_MAX_LENGTH} characters or fewer.`,
	);

/** The times, the exit, the balance and the rates belong to one trade, so no template holds them. */
export const tradeTemplateValuesSchema = tradeDraftValuesSchema.pick({
	symbol: true,
	market: true,
	sizeUnit: true,
	pointValue: true,
	tickSize: true,
	confirmedUnitQuoteCurrency: true,
	side: true,
	quantity: true,
	entryPrice: true,
	initialStopPrice: true,
	targetPrice: true,
	fees: true,
	setupId: true,
	tagIds: true,
	confidence: true,
	notes: true,
});
export type TradeTemplateValues = z.infer<typeof tradeTemplateValuesSchema>;
type ValueName = keyof TradeTemplateValues;

export type TradeTemplate = {
	id: number;
	name: string;
	values: TradeTemplateValues;
	/** Only the sample account shows its templates, and it shows no others. */
	sampleAccountId: number | null;
	/** The accounts that start each new trade with it. */
	defaultAccountIds: number[];
};

type Part = {
	name: ValueName;
	label: string;
	/** The facts that have no meaning without this part. */
	facts?: ValueName[];
	/** A price of one trade is old in the next one, so the trader must choose it. */
	isPrice?: boolean;
};
export const TEMPLATE_PARTS: Part[] = [
	{
		name: "symbol",
		label: "Symbol",
		facts: [
			"market",
			"sizeUnit",
			"pointValue",
			"tickSize",
			"confirmedUnitQuoteCurrency",
		],
	},
	{ name: "side", label: "Side" },
	{ name: "quantity", label: "Size" },
	{ name: "entryPrice", label: "Entry", isPrice: true },
	{ name: "initialStopPrice", label: "Stop", isPrice: true },
	{ name: "targetPrice", label: "Target", isPrice: true },
	{ name: "setupId", label: "Strategy" },
	{ name: "tagIds", label: "Tags" },
	{ name: "confidence", label: "Confidence" },
	{ name: "fees", label: "Fees" },
	{ name: "notes", label: "Note" },
];

const keysOf = ({ name, facts = [] }: Part) => [name, ...facts];

const isFilled = (value: unknown) =>
	Array.isArray(value) ? value.length > 0 : Boolean(value);

const isSame = (left: unknown, right: unknown) =>
	(!isFilled(left) && !isFilled(right)) ||
	JSON.stringify(left) === JSON.stringify(right);

/** The parts of the form that hold something. */
export const filledParts = (values: TradeTemplateValues) =>
	TEMPLATE_PARTS.filter(({ name }) => isFilled(values[name]));

export function pickParts(
	values: TradeTemplateValues,
	names: ReadonlySet<ValueName>,
): TradeTemplateValues {
	const keys = filledParts(values)
		.filter(({ name }) => names.has(name))
		.flatMap(keysOf);
	return Object.fromEntries(
		keys
			.filter((key) => isFilled(values[key]))
			.map((key) => [key, values[key]]),
	);
}

/** The form starts as a long, so Long alone is not a choice of the trader. */
const START: TradeTemplateValues = { side: TradeSide.Long };

/**
 * The form after the trader starts it from a template. `filled` is what a template put in it before.
 * What the trader typed stays, except in a part that the template has. `replaced` names those parts.
 */
export function startFromTemplate(
	values: Partial<TradeCaptureValues>,
	filled: TradeTemplateValues,
	template: TradeTemplateValues,
) {
	const before = { ...START, ...filled };
	const next: Partial<TradeCaptureValues> = { ...values };
	const replaced: string[] = [];
	for (const part of TEMPLATE_PARTS) {
		const keys = keysOf(part);
		const isTyped = keys.some(
			(key) => isFilled(values[key]) && !isSame(values[key], before[key]),
		);
		const hasPart = isFilled(template[part.name]);
		if (isTyped && !hasPart) continue;
		if (isTyped && keys.some((key) => !isSame(values[key], template[key])))
			replaced.push(part.label.toLowerCase());
		for (const key of keys) delete next[key];
		Object.assign(next, pickParts(template, new Set([part.name])));
	}
	return { values: next, replaced };
}

const LIST = new Intl.ListFormat("en-US");
export const listText = (names: string[]) => LIST.format(names);

/** "EURUSD, Long, size 0.5, with strategy and tags". */
export function describeTemplate(values: TradeTemplateValues) {
	const facts = [
		values.symbol,
		values.side && TRADE_SIDE_LABEL[values.side],
		values.quantity && `size ${values.quantity}`,
	].filter(Boolean);
	const shown = new Set<ValueName>(["symbol", "side", "quantity"]);
	const rest = filledParts(values)
		.filter(({ name }) => !shown.has(name))
		.map(({ label }) => label.toLowerCase());
	const text = facts.join(", ");
	if (!rest.length) return text;
	return text ? `${text}, with ${listText(rest)}` : `With ${listText(rest)}`;
}

/** The contract that the trader gave. Without one, the saved symbol or the built-in list fills the form. */
function contractOfTrade(trade: Trade) {
	const snapshot = trade.initialRiskSnapshot ?? trade.pnlCalculationSnapshot;
	if (!snapshot || snapshot.specSource === SpecSource.Registry) return {};
	const pointValue = savedPointValue(trade);
	const currency = savedUnitQuote(trade);
	const { market, sizeUnit } = savedMarket(trade);
	const isUnknown =
		!currency && Number(pointValue) === 1 && market === InstrumentKind.Unit;
	if (isUnknown) return {};
	return {
		market,
		sizeUnit,
		pointValue,
		confirmedUnitQuoteCurrency: currency,
		tickSize: trade.initialRiskSnapshot?.tickSize ?? "",
	};
}

/** The same kind of trade again. The times, the prices, the result and the words of the first trade stay out. */
export function duplicateOf(trade: Trade): Partial<TradeCaptureValues> {
	return {
		symbol: trade.symbol,
		side: trade.side,
		quantity: trade.quantity ?? "",
		setupId: trade.setupId ?? null,
		tagIds: trade.tags?.map(({ id }) => id) ?? [],
		...contractOfTrade(trade),
	};
}
