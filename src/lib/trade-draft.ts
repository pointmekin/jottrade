import { z } from "zod";
import { MARKET_LABEL, SIZE_UNIT_LABEL } from "./contract";
import type { DraftStorage } from "./review-autosave";
import {
	TRADE_CONFIDENCE_LABEL,
	TRADE_SIDE_LABEL,
	TradeConfidence,
	TradeSide,
} from "./trade";
import { tradeCaptureSchema } from "./trade-capture";
import { RiskCaptureSource, riskInputSchema } from "./trade-risk-schema";

export const TRADE_DRAFT_PREFIX = "jottrade.trade-draft.v1:";
export const TRADE_DRAFTS_CLEARED_EVENT = "jottrade:trade-drafts-cleared";
export const TRADE_DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const TRADE_DRAFT_SAVE_DELAY_MS = 500;

// A draft keeps partial input, so the text fields are not validated as prices here.
const draftText = z.string().max(20_000).optional();
export const tradeDraftValuesSchema = z.object({
	symbol: draftText,
	side: z.enum(TradeSide).optional(),
	entryDate: draftText,
	entryPrice: draftText,
	quantity: draftText,
	targetPrice: draftText.nullable(),
	initialStopPrice: draftText,
	entryQuoteToAccountRate: draftText,
	balanceAccount: draftText,
	confirmedUnitQuoteCurrency: draftText,
	pointValue: draftText,
	market: riskInputSchema.shape.market,
	sizeUnit: riskInputSchema.shape.sizeUnit,
	tickSize: draftText,
	captureSource: z.enum(RiskCaptureSource).optional(),
	exitPrice: draftText,
	exitDate: draftText,
	exitQuoteToAccountRate: draftText,
	fees: draftText,
	notes: draftText,
	ruleNote: draftText,
	setupId: z.number().int().positive().nullable().optional(),
	confidence: z.enum(TradeConfidence).nullable().optional(),
	tagIds: tradeCaptureSchema.shape.tagIds,
});
const tradeDraftSchema = z.object({
	v: z.literal(1),
	draftId: z.uuid(),
	savedAt: z.iso.datetime(),
	values: tradeDraftValuesSchema,
});
export type TradeDraft = z.infer<typeof tradeDraftSchema>;
export type TradeDraftValues = TradeDraft["values"];

export const TradeDraftStatus = {
	None: "none",
	Ready: "ready",
	Unreadable: "unreadable",
} as const;
export type StoredTradeDraft =
	| { status: typeof TradeDraftStatus.None }
	| { status: typeof TradeDraftStatus.Ready; draft: TradeDraft }
	| { status: typeof TradeDraftStatus.Unreadable };

export function tradeDraftKey(userId: string, portfolioId: number): string {
	return `${TRADE_DRAFT_PREFIX}${encodeURIComponent(userId)}:${portfolioId}`;
}

const DRAFT_TEXT_FIELDS = [
	"symbol",
	"entryPrice",
	"quantity",
	"targetPrice",
	"initialStopPrice",
	"entryQuoteToAccountRate",
	"balanceAccount",
	"confirmedUnitQuoteCurrency",
	"pointValue",
	"tickSize",
	"exitPrice",
	"exitDate",
	"exitQuoteToAccountRate",
	"fees",
	"notes",
	"ruleNote",
] as const satisfies (keyof TradeDraftValues)[];

/** True when the trader wrote something. The default side and time do not count. */
export const hasDraftContent = (values: TradeDraftValues) =>
	DRAFT_TEXT_FIELDS.some((name) => values[name]);

/** The draft as lines to paste, for a device that cannot store it. */
export function tradeDraftText(values: TradeDraftValues): string {
	const { side, market, sizeUnit, confidence } = values;
	const lines = [
		["Symbol", values.symbol],
		["Side", side && TRADE_SIDE_LABEL[side]],
		["Opened", values.entryDate],
		["Entry", values.entryPrice],
		["Size", values.quantity],
		["Size in", sizeUnit && SIZE_UNIT_LABEL[sizeUnit]],
		["Stop", values.initialStopPrice],
		["Target", values.targetPrice],
		["Closed", values.exitDate],
		["Exit", values.exitPrice],
		["Fees", values.fees],
		["Market", market && MARKET_LABEL[market]],
		["Value of one point", values.pointValue],
		["Quote currency", values.confirmedUnitQuoteCurrency],
		["Smallest price step", values.tickSize],
		["Entry FX rate", values.entryQuoteToAccountRate],
		["Exit FX rate", values.exitQuoteToAccountRate],
		["Balance when you opened it", values.balanceAccount],
		["Confidence", confidence && TRADE_CONFIDENCE_LABEL[confidence]],
		["Rule note", values.ruleNote],
		["Note", values.notes],
	];
	return lines
		.filter(([, value]) => value)
		.map(([label, value]) => `${label}: ${value}`)
		.join("\n");
}

export function readTradeDraft(
	storage: DraftStorage,
	key: string,
	now = Date.now(),
): StoredTradeDraft {
	const text = storage.getItem(key);
	if (text === null) return { status: TradeDraftStatus.None };
	let parsed: ReturnType<typeof tradeDraftSchema.safeParse>;
	try {
		parsed = tradeDraftSchema.safeParse(JSON.parse(text));
	} catch {
		return { status: TradeDraftStatus.Unreadable };
	}
	if (!parsed.success) return { status: TradeDraftStatus.Unreadable };
	if (now - Date.parse(parsed.data.savedAt) > TRADE_DRAFT_MAX_AGE_MS) {
		storage.removeItem(key);
		return { status: TradeDraftStatus.None };
	}
	return { status: TradeDraftStatus.Ready, draft: parsed.data };
}

export function writeTradeDraft(
	storage: DraftStorage,
	key: string,
	draft: TradeDraft,
): void {
	storage.setItem(key, JSON.stringify(draft));
}

export function clearAccountTradeDraft(
	userId: string,
	portfolioId: number,
): void {
	localStorage.removeItem(tradeDraftKey(userId, portfolioId));
}
