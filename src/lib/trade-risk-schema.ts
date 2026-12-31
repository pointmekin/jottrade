import { z } from "zod";
import { InstrumentKind, QuantityUnit } from "./instruments";
import { TradeSide } from "./trade";

export const RiskCaptureSource = {
	Manual: "MANUAL",
	Calculator: "CALCULATOR",
	Command: "COMMAND",
	LegacyAttested: "LEGACY_ATTESTED",
	Broker: "BROKER",
} as const;
export type RiskCaptureSource =
	(typeof RiskCaptureSource)[keyof typeof RiskCaptureSource];
export const ConversionSource = {
	Identity: "IDENTITY",
	InstrumentPrice: "INSTRUMENT_PRICE",
	UserProvided: "USER_PROVIDED",
	LegacyFallback: "LEGACY_UNIT_FALLBACK",
} as const;
export const SpecSource = {
	Registry: "REGISTRY",
	ConfirmedUnits: "USER_CONFIRMED_UNITS",
	Unknown: "UNKNOWN",
	LegacyFallback: "LEGACY_UNIT_FALLBACK",
} as const;
export const RiskUnavailableReason = {
	MissingStop: "No initial stop recorded",
	MissingFx: "An entry quote-to-account FX rate is required",
	UnknownSpec: "Confirm units and quote currency",
	InvalidInput: "Enter valid prices and quantity",
	CurrencyMismatch: "Account currency differs from the saved plan",
} as const;
export const positiveDecimal = z
	.string()
	.trim()
	.refine(
		(value) =>
			/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) &&
			Number.isFinite(Number(value)) &&
			Number(value) > 0,
		"Enter a positive decimal number.",
	);
export const optionalPositiveDecimal = z
	.union([positiveDecimal, z.literal("")])
	.optional();
/** The markets that a trader can choose for a symbol that JotTrade does not know. */
export const MARKETS = [
	InstrumentKind.Stock,
	InstrumentKind.Index,
	InstrumentKind.Cfd,
	InstrumentKind.Future,
	InstrumentKind.Unit,
] as const;
export type Market = (typeof MARKETS)[number];
/** How a market usually counts a size. The trader can choose another unit. */
export const SIZE_UNIT_OF: Record<Market, QuantityUnit> = {
	[InstrumentKind.Stock]: QuantityUnit.Shares,
	[InstrumentKind.Index]: QuantityUnit.Contracts,
	[InstrumentKind.Cfd]: QuantityUnit.Lots,
	[InstrumentKind.Future]: QuantityUnit.Contracts,
	[InstrumentKind.Unit]: QuantityUnit.Units,
};
export const riskInputSchema = z.object({
	initialStopPrice: optionalPositiveDecimal,
	entryQuoteToAccountRate: optionalPositiveDecimal,
	balanceAccount: z
		.string()
		.trim()
		.refine(
			(v) => v === "" || (Number.isFinite(Number(v)) && Number(v) >= 0),
			"Balance must be nonnegative.",
		)
		.optional(),
	confirmedUnitQuoteCurrency: z
		.union([
			z
				.string()
				.trim()
				.regex(
					/^[A-Za-z]{3}$/,
					"Enter a three-letter quote currency, e.g. USD, or leave blank.",
				),
			z.literal(""),
		])
		.optional(),
	/** The money of a price move of 1.00, for a quantity of 1. Blank is 1, as for a share. */
	pointValue: optionalPositiveDecimal,
	market: z.union([z.enum(MARKETS), z.literal("")]).optional(),
	sizeUnit: z.union([z.enum(QuantityUnit), z.literal("")]).optional(),
	tickSize: optionalPositiveDecimal,
	captureSource: z.enum(RiskCaptureSource).optional(),
});
export type RiskInputs = z.infer<typeof riskInputSchema>;
export const initialRiskSnapshotSchema = z.object({
	version: z.literal(1),
	symbol: z.string(),
	side: z.enum(TradeSide),
	entryDate: z.string(),
	entryPrice: z.string(),
	quantity: z.string(),
	stopPrice: z.string().nullable(),
	targetPrice: z.string().nullable(),
	instrumentSymbol: z.string(),
	instrumentKind: z.enum(InstrumentKind),
	quantityUnit: z.enum(QuantityUnit),
	contractSize: z.string(),
	/** Only when the trader or a saved symbol gave it. */
	tickSize: z.string().optional(),
	quoteCurrency: z.string().nullable(),
	accountCurrency: z.string(),
	specSource: z.enum(SpecSource),
	quoteToAccountRate: z.string().nullable(),
	conversionSource: z.enum(ConversionSource).nullable(),
	conversionAsOf: z.string().nullable(),
	balanceAccount: z.string().nullable(),
	balanceAsOf: z.string().nullable(),
	balanceSource: z.literal("USER_REVIEWED").nullable(),
	riskBasis: z.literal("PRICE_DISTANCE"),
	estimatedCostsIncluded: z.literal(false),
	captureSource: z.enum(RiskCaptureSource),
	capturedAt: z.string(),
	unavailableReason: z.enum(RiskUnavailableReason).nullable(),
});
export type InitialRiskSnapshot = z.infer<typeof initialRiskSnapshotSchema>;
/** The market and the size unit that a snapshot holds. Empty when JotTrade knows the instrument. */
export function marketOf({
	specSource,
	instrumentKind,
	quantityUnit,
}: Pick<
	InitialRiskSnapshot,
	"specSource" | "instrumentKind" | "quantityUnit"
>): Pick<RiskInputs, "market" | "sizeUnit"> {
	const market = MARKETS.find((kind) => kind === instrumentKind);
	if (specSource === SpecSource.Registry || !market) return {};
	return { market, sizeUnit: quantityUnit };
}
/** The point value that a snapshot holds. Undefined when the instrument has a contract size of its own. */
export const pointValueOf = ({
	specSource,
	contractSize,
}: Pick<InitialRiskSnapshot, "specSource" | "contractSize">) =>
	specSource === SpecSource.Registry ? undefined : contractSize;
export const riskPlanSchema = z.object({
	initialStopPrice: z.string().nullable(),
	initialTargetPrice: z.string().nullable(),
	initialRiskAmount: z.string().nullable(),
	initialRiskPercent: z.string().nullable(),
	initialRiskSnapshot: initialRiskSnapshotSchema.nullable(),
});
export const riskCorrectionSchema = z.object({
	correctedAt: z.string(),
	reason: z.string(),
	revisionBefore: z.number(),
	revisionAfter: z.number(),
	previous: riskPlanSchema,
	replacement: riskPlanSchema,
});
export type RiskCorrection = z.infer<typeof riskCorrectionSchema>;
export type RiskPlan = z.infer<typeof riskPlanSchema>;
