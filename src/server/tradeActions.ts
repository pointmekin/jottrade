import { createServerFn } from "@tanstack/react-start";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { newIds } from "@/db/new-ids";
import {
	addInCurrency,
	inCurrency,
	lockAccountInUse,
	lockPortfolioInCurrency,
	requireOwnedPortfolio,
} from "@/db/portfolios";
import { loadRuleContext } from "@/db/risk-rule-context";
import { trades } from "@/db/schema";
import {
	activeStrategySql,
	assertActiveStrategySql,
	requireOwnedStrategy,
} from "@/db/strategies";
import { moveToBin } from "@/db/trade-bin";
import { ownedTrade } from "@/db/trade-filter";
import { insertTradeTags } from "@/db/trade-tags";
import { ACCOUNT_ARCHIVED } from "@/lib/account";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { newPosition } from "@/lib/open-positions";
import { calculateManualPnl } from "@/lib/pnl-context";
import {
	evaluateEntry,
	hasViolation,
	RULES_UNREADABLE,
	type RuleEntry,
	type StoredRuleCheck,
} from "@/lib/risk-rule-evaluation";
import { TradeConfidence, TradeStatus } from "@/lib/trade";
import { refineNewClose, tradeCaptureSchema } from "@/lib/trade-capture";
import { calculateInitialRisk } from "@/lib/trade-risk";
import {
	optionalPositiveDecimal,
	RiskCaptureSource,
} from "@/lib/trade-risk-schema";
import {
	assertCloseIsValid,
	assertExitKept,
	assertFillFieldsKept,
	assertInitialPlanPreserved,
	blankDecimalsToNull,
	manualPnlForUpdate,
} from "@/lib/trade-update";
import { authMiddleware } from "./auth-middleware";

const tradeSchema = tradeCaptureSchema.extend({
	portfolioId: z.number().int().positive(),
});
const createTradeSchema = tradeSchema
	.extend({ clientDraftId: z.uuid().optional() })
	.superRefine(refineNewClose);
const updateTradeSchema = tradeSchema
	.omit({
		initialStopPrice: true,
		entryQuoteToAccountRate: true,
		balanceAccount: true,
		pointValue: true,
		market: true,
		sizeUnit: true,
		tickSize: true,
		captureSource: true,
		ruleNote: true,
		tagIds: true,
	})
	.partial()
	.extend({
		id: z.number().int().positive(),
		expectedRevision: z.number().int().nonnegative().optional(),
		expectedAnnotationRevision: z.number().int().nonnegative().optional(),
		managementStopPrice: optionalPositiveDecimal.nullable(),
		confidence: z.enum(TradeConfidence).optional(),
		mistake: z.string().optional(),
	})
	.strict();

// A read failure must not fail the save, so the check is Unknown.
async function entryRuleCheck(
	userId: string,
	portfolioId: number,
	entry: RuleEntry,
	capture: Pick<
		z.infer<typeof createTradeSchema>,
		"captureSource" | "ruleNote"
	>,
): Promise<StoredRuleCheck | null> {
	const stored = {
		v: 1 as const,
		evaluatedAt: new Date().toISOString(),
		captureSource: capture.captureSource ?? RiskCaptureSource.Manual,
		acknowledged: false,
		note: null,
		reason: null,
	};
	try {
		const context = await loadRuleContext(userId, portfolioId, entry.entryDate);
		const check = evaluateEntry(context, entry);
		if (check.version === null) return null;
		if (!hasViolation(check)) return { ...stored, ...check };
		const note = capture.ruleNote || null;
		return { ...stored, ...check, acknowledged: true, note };
	} catch (error) {
		console.error("Entry rule check failed", error);
		return {
			...stored,
			version: null,
			timezone: null,
			dayKey: null,
			outcomes: [],
			reason: RULES_UNREADABLE,
		};
	}
}

/** A trade with tags takes its id first, so the tags go in with the trade or not at all. */
async function tagLinks(userId: string, tagIds: number[] = []) {
	if (!tagIds.length) return { tradeId: undefined, inserts: [] };
	const [tradeId] = await newIds("trades", 1);
	return { tradeId, inserts: [insertTradeTags(userId, tradeId, tagIds)] };
}

/** The trade that an earlier try of the same form saved. Without one, it throws `otherwise`. */
async function savedTrade(
	userId: string,
	clientDraftId: string | undefined,
	otherwise: string,
) {
	if (!clientDraftId) throw new Error(otherwise);
	const [existing] = await db
		.select({
			id: trades.id,
			ruleCheck: trades.ruleCheck,
			deletedAt: trades.deletedAt,
		})
		.from(trades)
		.where(
			and(eq(trades.userId, userId), eq(trades.clientDraftId, clientDraftId)),
		);
	if (!existing) throw new Error(otherwise);
	if (existing.deletedAt)
		throw new Error(
			"You saved this trade before and then deleted it. Restore it in Settings, Your data.",
		);
	return {
		success: true,
		id: existing.id,
		duplicate: true,
		ruleCheck: existing.ruleCheck,
	};
}

export const createTrade = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(createTradeSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const portfolio = await requireOwnedPortfolio(userId, data.portfolioId);
		if (portfolio.archivedAt)
			// A retry still finds the trade when only the answer of its save was lost.
			return savedTrade(userId, data.clientDraftId, ACCOUNT_ARCHIVED);
		await requireOwnedStrategy(userId, data.setupId);
		const accountCurrency = portfolio.currency ?? DEFAULT_CURRENCY;
		const execution = blankDecimalsToNull({ ...data });
		delete execution.entryQuoteToAccountRate;
		delete execution.balanceAccount;
		delete execution.confirmedUnitQuoteCurrency;
		delete execution.pointValue;
		delete execution.market;
		delete execution.sizeUnit;
		delete execution.tickSize;
		delete execution.captureSource;
		delete execution.ruleNote;
		const { setupId, clientDraftId, tagIds } = data;
		delete execution.tagIds;
		const tags = await tagLinks(userId, tagIds);
		const plan = calculateInitialRisk({ ...data, accountCurrency });
		const isClosing = Boolean(data.exitPrice);
		const pnl = data.exitPrice
			? calculateManualPnl({
					...data,
					exitPrice: data.exitPrice,
					accountCurrency,
				})
			: undefined;
		const entryDate = new Date(data.entryDate);
		const exitDate = data.exitDate ? new Date(data.exitDate) : null;
		const ruleCheck = await entryRuleCheck(
			userId,
			portfolio.id,
			{
				entryDate,
				plan,
				position: newPosition(data),
				exit: pnl
					? { at: exitDate ?? entryDate, netPnl: Number(pnl.netPnl) }
					: null,
			},
			data,
		);
		const insert = db.insert(trades).values({
			...execution,
			id: tags.tradeId,
			userId,
			...plan,
			managementStopPrice: data.initialStopPrice || null,
			entryDate,
			exitDate,
			fees: data.fees || "0",
			netPnl: pnl?.netPnl,
			returnPercent: pnl?.returnPercent,
			pnlCalculationSnapshot: pnl?.pnlCalculationSnapshot,
			exitQuoteToAccountRate: pnl?.exitQuoteToAccountRate ?? null,
			status:
				data.status ?? (isClosing ? TradeStatus.Closed : TradeStatus.Open),
			ruleCheck,
		});
		let created: { id: number } | undefined;
		try {
			const results = await addInCurrency(
				{ userId, portfolioId: portfolio.id },
				accountCurrency,
				() =>
					db.batch([
						lockAccountInUse(userId, portfolio.id, accountCurrency),
						...(setupId
							? [db.execute(assertActiveStrategySql(userId, setupId))]
							: []),
						insert
							.onConflictDoNothing({
								target: [trades.userId, trades.clientDraftId],
								where: sql`${trades.clientDraftId} IS NOT NULL`,
							})
							.returning({ id: trades.id }),
						...tags.inserts,
					]),
			);
			[created] = results[setupId ? 2 : 1] as { id: number }[];
		} catch (error) {
			await requireOwnedStrategy(userId, setupId);
			throw error;
		}
		if (created)
			return { success: true, id: created.id, duplicate: false, ruleCheck };
		return savedTrade(userId, clientDraftId, "Trade was not saved.");
	});

const tradeIdSchema = z.object({ id: z.number().int().positive() });

type ExistingTrade = typeof trades.$inferSelect;
type TradeChanges = Omit<
	z.infer<typeof updateTradeSchema>,
	"id" | "expectedRevision" | "expectedAnnotationRevision"
>;

function validateUpdateRevision(
	existing: ExistingTrade,
	changes: TradeChanges,
	expectedRevision?: number,
	expectedAnnotationRevision?: number,
) {
	if (
		existing.importHash &&
		changes.portfolioId !== undefined &&
		changes.portfolioId !== existing.portfolioId
	)
		throw new Error(
			"Imported trades cannot move accounts. Undo an eligible import and reimport into the intended account.",
		);
	if (
		expectedRevision !== undefined &&
		expectedRevision !== existing.editRevision
	)
		throw new Error("Trade changed. Reload before saving.");
	if (
		changes.notes !== undefined &&
		expectedRevision === undefined &&
		expectedAnnotationRevision === undefined
	)
		throw new Error(
			"Notes require the client annotation baseline. Reload before saving.",
		);
	if (
		changes.notes !== undefined &&
		expectedAnnotationRevision !== undefined &&
		expectedAnnotationRevision !== existing.annotationRevision
	)
		throw new Error("Notes changed. Reload before saving.");
}

/** The removal of the sample account must not delete a real trade, and no real account gets an invented one. An archived account gets nothing. */
async function refuseMove(
	userId: string,
	fromId: number,
	to: { id: number; isSample: boolean; archivedAt: Date | null },
) {
	if (fromId === to.id) return;
	const from = await requireOwnedPortfolio(userId, fromId);
	if (from.isSample || to.isSample)
		throw new Error("A trade cannot move into or out of the sample account.");
	if (to.archivedAt) throw new Error(ACCOUNT_ARCHIVED);
}

/** Only a trade that is not closed can lose its exit time. */
function exitDateForUpdate(
	existing: ExistingTrade,
	{ exitDate }: TradeChanges,
) {
	if (exitDate) return new Date(exitDate);
	const isCleared = exitDate === "" && existing.status !== TradeStatus.Closed;
	return isCleared ? null : undefined;
}

/** Only a trade that comes from another account is new for the account. */
const ADD_TO_ACCOUNT = { lock: lockAccountInUse, run: addInCurrency };
const KEEP_IN_ACCOUNT = { lock: lockPortfolioInCurrency, run: inCurrency };

export const updateTrade = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(updateTradeSchema)
	.handler(
		async ({
			data: { id, expectedRevision, expectedAnnotationRevision, ...changes },
			context,
		}) => {
			const { userId } = context;
			const [existing] = await db
				.select()
				.from(trades)
				.where(ownedTrade(userId, id));
			if (!existing) throw new Error("Trade not found");
			validateUpdateRevision(
				existing,
				changes,
				expectedRevision,
				expectedAnnotationRevision,
			);
			assertFillFieldsKept(existing, changes);
			assertInitialPlanPreserved(existing, changes);
			assertExitKept(existing, changes);
			assertCloseIsValid(existing, changes);
			const portfolio = await requireOwnedPortfolio(
				userId,
				changes.portfolioId ?? existing.portfolioId,
			);
			await refuseMove(userId, existing.portfolioId, portfolio);
			const newSetupId =
				changes.setupId !== existing.setupId ? changes.setupId : undefined;
			await requireOwnedStrategy(userId, newSetupId);
			const execution = blankDecimalsToNull({ ...changes });
			delete execution.confirmedUnitQuoteCurrency;
			const accountCurrency = portfolio.currency ?? DEFAULT_CURRENCY;
			const { isRecalculated, ...pnl } = manualPnlForUpdate(
				existing,
				changes,
				accountCurrency,
			);
			const closesNow = isRecalculated && changes.exitPrice && !changes.status;
			const status = closesNow
				? TradeStatus.Closed
				: (changes.status ?? existing.status);
			const revision = expectedRevision ?? existing.editRevision;
			const update = db
				.update(trades)
				.set({
					...execution,
					...pnl,
					status,
					entryDate: changes.entryDate
						? new Date(changes.entryDate)
						: undefined,
					exitDate: exitDateForUpdate(existing, changes),
					editRevision: sql`${trades.editRevision} + 1`,
					annotationRevision:
						changes.notes !== undefined
							? sql`${trades.annotationRevision} + 1`
							: undefined,
				})
				.where(
					and(
						ownedTrade(userId, id),
						eq(trades.editRevision, revision),
						changes.notes !== undefined &&
							expectedAnnotationRevision !== undefined
							? eq(trades.annotationRevision, expectedAnnotationRevision)
							: undefined,
						newSetupId ? activeStrategySql(userId, newSetupId) : undefined,
					),
				)
				.returning({ id: trades.id });
			const isMove = portfolio.id !== existing.portfolioId;
			const { lock, run } = isMove ? ADD_TO_ACCOUNT : KEEP_IN_ACCOUNT;
			const [, updated] = await run(
				{ userId, portfolioId: portfolio.id },
				accountCurrency,
				() => db.batch([lock(userId, portfolio.id, accountCurrency), update]),
			);
			if (!updated.length)
				throw new Error(
					"Trade changed. Reload and review your changes before retrying.",
				);
			return { success: true };
		},
	);

export const deleteTrade = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(tradeIdSchema)
	.handler(async ({ data, context }) => {
		await moveToBin(context.userId, data.id);
		return { success: true };
	});
