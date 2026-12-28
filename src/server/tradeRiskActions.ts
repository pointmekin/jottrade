import { createServerFn } from "@tanstack/react-start";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { loadOpenRisk } from "@/db/open-risk";
import {
	inCurrency,
	lockPortfolioInCurrency,
	requireOwnedPortfolio,
} from "@/db/portfolios";
import { loadPosition, writePositionFills } from "@/db/positions";
import { trades } from "@/db/schema";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { shouldRecalculatePnl } from "@/lib/finance";
import { tradeCaptureSchema } from "@/lib/trade-capture";
import { calculateInitialRisk } from "@/lib/trade-risk";
import {
	RiskCaptureSource,
	type RiskCorrection,
	type RiskPlan,
} from "@/lib/trade-risk-schema";
import {
	assertCloseIsValid,
	isPointValueChanged,
	manualPnlFieldsForUpdate,
} from "@/lib/trade-update";
import { authMiddleware } from "./auth-middleware";

const correctionSchema = tradeCaptureSchema
	.omit({
		notes: true,
		status: true,
		exitPrice: true,
		exitDate: true,
		exitQuoteToAccountRate: true,
		fees: true,
		confidence: true,
	})
	.extend({
		id: z.number().int().positive(),
		expectedRevision: z.number().int().nonnegative(),
		reason: z.string().trim().min(1).max(500),
		correctExecutionInputs: z.boolean().default(false),
	})
	.strict();

/** The open trades of one account, with what each still risks. */
export const getOpenRisk = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(z.object({ portfolioId: z.number().int().positive() }))
	.handler(({ data, context }) =>
		loadOpenRisk(context.userId, data.portfolioId),
	);

/** A new point value changes the P&L of each exit. Returns the revision after the write. */
async function correctFills(
	trade: typeof trades.$inferSelect,
	pointValue: string | undefined,
	revision: number,
) {
	if (!trade.executionCount || !isPointValueChanged(trade, pointValue))
		return revision;
	const position = await loadPosition(trade.userId, trade.id);
	const instrument = { ...position.instrument, pointValue };
	await writePositionFills(
		trade.userId,
		{ ...position, instrument },
		position.fills,
		revision,
	);
	return revision + 1;
}

export const correctTradeInitialRisk = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(correctionSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const [existing] = await db
			.select()
			.from(trades)
			.where(and(eq(trades.id, data.id), eq(trades.userId, userId)));
		if (!existing) throw new Error("Trade not found");
		if (
			data.correctExecutionInputs &&
			!shouldRecalculatePnl(existing.importHash)
		)
			throw new Error(
				"Imported execution corrections must use import reconciliation. Correct the original risk plan separately.",
			);
		if (data.correctExecutionInputs && existing.executionCount > 0)
			throw new Error("This trade has fills. Edit the fills instead.");
		if (existing.editRevision !== data.expectedRevision)
			throw new Error(
				"Trade changed. Reload before correcting the original plan.",
			);
		if (data.correctExecutionInputs)
			assertCloseIsValid(existing, { entryDate: data.entryDate });
		const portfolio = await requireOwnedPortfolio(userId, existing.portfolioId);
		const accountCurrency = portfolio.currency ?? DEFAULT_CURRENCY;
		const replacement = calculateInitialRisk({
			...data,
			accountCurrency,
			captureSource:
				existing.initialRiskSnapshot?.captureSource ??
				RiskCaptureSource.LegacyAttested,
		});
		const previous: RiskPlan = {
			initialStopPrice: existing.initialStopPrice,
			initialTargetPrice: existing.initialTargetPrice,
			initialRiskAmount: existing.initialRiskAmount,
			initialRiskPercent: existing.initialRiskPercent,
			initialRiskSnapshot: existing.initialRiskSnapshot,
		};
		const revision = await correctFills(
			existing,
			data.pointValue,
			data.expectedRevision,
		);
		const history: RiskCorrection = {
			correctedAt: new Date().toISOString(),
			reason: data.reason,
			revisionBefore: data.expectedRevision,
			revisionAfter: revision + 1,
			previous,
			replacement,
		};
		const execution = data.correctExecutionInputs
			? {
					symbol: data.symbol,
					side: data.side,
					entryDate: new Date(data.entryDate),
					entryPrice: data.entryPrice,
					quantity: data.quantity,
				}
			: {};
		const pnlChanges = data.correctExecutionInputs
			? data
			: {
					pointValue: data.pointValue,
					market: data.market,
					sizeUnit: data.sizeUnit,
				};
		const pnl =
			existing.executionCount > 0
				? {}
				: manualPnlFieldsForUpdate(existing, pnlChanges, accountCurrency);
		const update = db
			.update(trades)
			.set({
				...execution,
				...pnl,
				...replacement,
				riskCorrectionHistory: sql`coalesce(${trades.riskCorrectionHistory}, '[]'::jsonb) || ${JSON.stringify([history])}::jsonb`,
				editRevision: sql`${trades.editRevision} + 1`,
			})
			.where(
				and(
					eq(trades.id, data.id),
					eq(trades.userId, userId),
					eq(trades.portfolioId, existing.portfolioId),
					eq(trades.editRevision, revision),
				),
			)
			.returning({ id: trades.id });
		const [, updated] = await inCurrency(
			{ userId, portfolioId: portfolio.id },
			accountCurrency,
			() =>
				db.batch([
					lockPortfolioInCurrency(userId, portfolio.id, accountCurrency),
					update,
				]),
		);
		if (!updated.length)
			throw new Error(
				"Trade changed. Reload before correcting the original plan.",
			);
		return { success: true };
	});
