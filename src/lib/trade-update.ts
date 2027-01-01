import { shouldRecalculatePnl } from "./finance";
import { resolveInstrumentSpec } from "./instruments";
import { calculateManualPnl } from "./pnl-context";
import { type Trade, TradeStatus } from "./trade";
import type { TradeCaptureValues } from "./trade-capture";
import {
	CloseError,
	type CloseIssue,
	isExitBeforeEntry,
	newCloseIssues,
} from "./trade-close";
import { resolveRiskInstrument } from "./trade-risk";
import { marketOf, pointValueOf, SpecSource } from "./trade-risk-schema";

export type TradeUpdateFields = Partial<TradeCaptureValues> & {
	portfolioId?: number;
	managementStopPrice?: string | null;
};
export type StoredTrade = Trade & { importHash: string | null };
const PNL_FIELDS = [
	"symbol",
	"side",
	"entryPrice",
	"exitPrice",
	"exitDate",
	"quantity",
	"fees",
	"exitQuoteToAccountRate",
	"confirmedUnitQuoteCurrency",
	"pointValue",
	"portfolioId",
] as const;

export function hasPnlChanges(existing: Trade, changes: TradeUpdateFields) {
	return PNL_FIELDS.some((key) => {
		const value = changes[key];
		if (value === undefined) return false;
		if (key === "confirmedUnitQuoteCurrency")
			return value !== savedUnitQuote(existing);
		if (key === "pointValue")
			return isPointValueChanged(existing, String(value));
		const stored = existing[key];
		if (key === "exitDate")
			return dateDiffers(String(value || ""), existing.exitDate);
		if (isDecimalField(key)) return !sameDecimal(value, stored);
		return String(value || "") !== String(stored ?? "");
	});
}

export function savedUnitQuote(existing: Trade) {
	// An open trade has no P&L yet, so the currency of its contract is only in the plan.
	const context =
		existing.pnlCalculationSnapshot ?? existing.initialRiskSnapshot;
	if (context?.specSource === SpecSource.ConfirmedUnits)
		return context.quoteCurrency ?? "";
	return "";
}

/** The plan comes first, because a correction of the point value always writes it. */
export function savedPointValue(
	existing: Pick<Trade, "initialRiskSnapshot" | "pnlCalculationSnapshot">,
): string | undefined {
	const { initialRiskSnapshot: plan, pnlCalculationSnapshot: pnl } = existing;
	return (plan && pointValueOf(plan)) ?? (pnl ? pointValueOf(pnl) : undefined);
}

/** The market and the size unit that the trade keeps, also after its saved symbol changes. */
export function savedMarket({
	initialRiskSnapshot: plan,
	pnlCalculationSnapshot: pnl,
}: Pick<Trade, "initialRiskSnapshot" | "pnlCalculationSnapshot">) {
	const snapshot = plan ?? pnl;
	return snapshot ? marketOf(snapshot) : {};
}

/** "shares": the word after the size of a saved trade. */
export function unitOfTrade(
	trade: Pick<
		Trade,
		"symbol" | "initialRiskSnapshot" | "pnlCalculationSnapshot"
	>,
) {
	const { quantityUnit } =
		trade.initialRiskSnapshot ??
		trade.pnlCalculationSnapshot ??
		resolveInstrumentSpec(trade.symbol);
	return quantityUnit.toLowerCase();
}

/** A blank point value is 1. */
export const isPointValueChanged = (
	existing: Trade,
	pointValue: string | undefined,
) =>
	!resolveInstrumentSpec(existing.symbol).quoteCurrency &&
	Number(pointValue || 1) !== Number(savedPointValue(existing) ?? 1);

export function manualPnlForUpdate(
	existing: StoredTrade,
	changes: TradeUpdateFields,
	accountCurrency: string,
) {
	if (
		!shouldRecalculatePnl(existing.importHash) ||
		!hasPnlChanges(existing, changes)
	)
		return { isRecalculated: false as const };
	const exitPrice = changes.exitPrice || existing.exitPrice;
	const entryPrice = changes.entryPrice || existing.entryPrice;
	const quantity = changes.quantity || existing.quantity;
	if (!exitPrice || !entryPrice || !quantity)
		return { isRecalculated: false as const };
	const unitQuote = reviewedPnlContext(existing, changes, accountCurrency);
	const pnl = calculateManualPnl({
		symbol: changes.symbol ?? existing.symbol,
		side: changes.side ?? existing.side,
		entryPrice,
		exitPrice,
		quantity,
		accountCurrency,
		fees: changes.fees ?? existing.fees,
		exitDate: changes.exitDate || existing.exitDate?.toISOString(),
		exitQuoteToAccountRate:
			changes.exitQuoteToAccountRate ?? existing.exitQuoteToAccountRate,
		confirmedUnitQuoteCurrency: unitQuote,
		pointValue: changes.pointValue ?? savedPointValue(existing),
		...savedMarket(existing),
		...(changes.market && {
			market: changes.market,
			sizeUnit: changes.sizeUnit,
		}),
	});
	return { ...pnl, isRecalculated: true as const };
}

const NULLABLE_DECIMAL_FIELDS = [
	"targetPrice",
	"exitPrice",
	"exitQuoteToAccountRate",
	"managementStopPrice",
	"initialStopPrice",
	"entryQuoteToAccountRate",
] as const;
type NullableDecimalField = (typeof NULLABLE_DECIMAL_FIELDS)[number];
type DecimalInputs = Partial<
	Record<NullableDecimalField | "fees", string | null | undefined>
>;
export type DecimalWrite<T extends DecimalInputs> = {
	[K in keyof T]: K extends NullableDecimalField ? T[K] | null : T[K];
};

// PostgreSQL numeric columns refuse "", so a blank form field is stored as
// "no value"; blank fees are zero fees, as on create.
export function blankDecimalsToNull<T extends DecimalInputs>(
	values: T,
): DecimalWrite<T> {
	const write: DecimalInputs = { ...values };
	for (const key of NULLABLE_DECIMAL_FIELDS)
		if (write[key] === "") write[key] = null;
	if (write.fees === "") write.fees = "0";
	return write as DecimalWrite<T>;
}

export function assertExitKept(
	existing: StoredTrade,
	changes: TradeUpdateFields,
) {
	if (existing.exitPrice && changes.exitPrice === "")
		throw new Error(
			"A closed trade keeps its exit price. Enter the corrected exit price instead.",
		);
}

/**
 * Checks only what the edit changes, so an old trade with no exit time stays editable.
 * Fills, grouped rows and broker trades have their own rules.
 */
export function closeIssuesForUpdate(
	existing: Trade,
	changes: TradeUpdateFields,
): CloseIssue[] {
	const hasOwnRules =
		existing.importHash ||
		existing.brokerSource ||
		existing.executionCount ||
		existing.groupedIntoId;
	if (hasOwnRules) return [];
	const isClosed = existing.status === TradeStatus.Closed;
	const isExitChanged = isDateChanged(changes.exitDate, existing.exitDate);
	const isEntryChanged = isDateChanged(changes.entryDate, existing.entryDate);
	if (isClosed && isExitChanged && !changes.exitDate)
		return [{ field: "exitDate", message: CloseError.TimeKept }];
	const next = {
		entryDate: changes.entryDate ?? existing.entryDate.toISOString(),
		exitDate: changes.exitDate ?? existing.exitDate?.toISOString(),
		exitPrice: changes.exitPrice ?? existing.exitPrice,
	};
	if (!isClosed && closesTrade(existing, changes))
		return newCloseIssues({ ...next, status: TradeStatus.Closed });
	if (!isClosed && isExitChanged) return newCloseIssues(next);
	if (!(isExitChanged || isEntryChanged) || !isExitBeforeEntry(next)) return [];
	return isExitChanged
		? [{ field: "exitDate", message: CloseError.ExitBeforeEntry }]
		: [{ field: "entryDate", message: CloseError.EntryAfterExit }];
}

const isDateChanged = (
	value: string | undefined,
	stored: Date | null | undefined,
) => value !== undefined && dateDiffers(value, stored);

const closesTrade = (existing: Trade, changes: TradeUpdateFields) =>
	changes.status === TradeStatus.Closed ||
	(Boolean(changes.exitPrice) && hasPnlChanges(existing, changes));

export function assertCloseIsValid(
	existing: Trade,
	changes: TradeUpdateFields,
) {
	const [issue] = closeIssuesForUpdate(existing, changes);
	if (issue) throw new Error(issue.message);
}

/** True when the prices, times, size and fees come from fills, or from a row of a grouped position. */
export const hasFillFacts = (
	trade: Pick<Trade, "executionCount" | "groupedIntoId">,
) => Boolean(trade.executionCount || trade.groupedIntoId);

export function assertFillFieldsKept(
	existing: StoredTrade & {
		executionCount: number;
		groupedIntoId?: number | null;
	},
	changes: TradeUpdateFields,
) {
	if (!hasFillFacts(existing)) return;
	const isChanged =
		hasPnlChanges(existing, {
			...changes,
			fees: changes.fees === "" ? "0" : changes.fees,
		}) ||
		isDateChanged(changes.entryDate, existing.entryDate) ||
		(changes.status !== undefined && changes.status !== existing.status);
	if (isChanged && existing.groupedIntoId)
		throw new Error(
			"This broker row is grouped into a position. Ungroup it first.",
		);
	if (isChanged)
		throw new Error("This trade has fills. Edit the fills instead.");
}

export function assertInitialPlanPreserved(
	existing: StoredTrade,
	changes: TradeUpdateFields,
) {
	if (!existing.initialRiskSnapshot) return;
	const identityFields = [
		"symbol",
		"side",
		"entryPrice",
		"entryDate",
		"portfolioId",
	] as const;
	for (const key of identityFields) {
		const supplied = changes[key];
		if (supplied === undefined) continue;
		const old =
			key === "entryDate" ? existing.entryDate.toISOString() : existing[key];
		const matches =
			key === "entryPrice"
				? sameDecimal(supplied, old)
				: String(supplied) === String(old);
		if (!matches)
			throw new Error(
				"Use Correct stop and target to change entry facts on a trade with a saved plan.",
			);
	}
}

function reviewedPnlContext(
	existing: StoredTrade,
	changes: TradeUpdateFields,
	accountCurrency: string,
) {
	const context = existing.pnlCalculationSnapshot;
	const unitQuote =
		changes.confirmedUnitQuoteCurrency ??
		(savedUnitQuote(existing) || undefined);
	const nextSpec = resolveRiskInstrument(
		changes.symbol ?? existing.symbol,
		unitQuote,
	).spec;
	if (
		context &&
		existing.exitQuoteToAccountRate &&
		nextSpec.quoteCurrency !== context.quoteCurrency
	)
		throw new Error(
			"Review P&L conversion before changing the execution quote currency.",
		);
	if (
		context &&
		context.accountCurrency !== accountCurrency &&
		changes.exitQuoteToAccountRate === undefined
	)
		throw new Error("Review P&L conversion for the new account currency.");
	const changedExitTime =
		changes.exitDate !== undefined &&
		dateDiffers(changes.exitDate, existing.exitDate);
	if (
		changedExitTime &&
		existing.exitQuoteToAccountRate &&
		changes.exitQuoteToAccountRate === undefined
	)
		throw new Error(
			"Review the external exit FX rate when correcting the exit date.",
		);
	return unitQuote;
}

function sameDecimal(left: unknown, right: unknown) {
	if (!left || !right) return String(left || "") === String(right || "");
	return Number(left) === Number(right);
}

function isDecimalField(key: string) {
	return [
		"entryPrice",
		"exitPrice",
		"quantity",
		"fees",
		"exitQuoteToAccountRate",
	].includes(key);
}

function dateDiffers(value: string, stored: Date | null | undefined) {
	if (!value || !stored) return Boolean(value) !== Boolean(stored);
	return Date.parse(value) !== stored.getTime();
}

export function manualPnlFieldsForUpdate(
	existing: StoredTrade,
	changes: TradeUpdateFields,
	accountCurrency: string,
) {
	const result = manualPnlForUpdate(existing, changes, accountCurrency);
	if (!result.isRecalculated) return {};
	return {
		netPnl: result.netPnl,
		returnPercent: result.returnPercent,
		pnlCalculationSnapshot: result.pnlCalculationSnapshot,
		exitQuoteToAccountRate: result.exitQuoteToAccountRate,
	};
}
