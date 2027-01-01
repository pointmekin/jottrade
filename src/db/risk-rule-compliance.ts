import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { loadPositions } from "@/db/losing-adds";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { withRealizations } from "@/db/positions";
import { cashFlows, riskRuleVersions, trades } from "@/db/schema";
import { positionRow } from "@/db/trade-filter";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { needsPositions } from "@/lib/position-rules";
import type { ComplianceHistory } from "@/lib/risk-rule-compliance";
import { storedRiskRulesSchema } from "@/lib/risk-rules";
import type { InitialRiskSnapshot } from "@/lib/trade-risk-schema";

const toNumber = (value: string | null) =>
	value === null ? null : Number(value);

const ownedRows =
	(userId: string, portfolioId: number) =>
	(table: typeof trades | typeof cashFlows | typeof riskRuleVersions) =>
		and(eq(table.userId, userId), eq(table.portfolioId, portfolioId));

async function loadRuleVersions(userId: string, portfolioId: number) {
	const rows = await db
		.select({
			version: riskRuleVersions.version,
			rules: riskRuleVersions.rules,
			timezone: riskRuleVersions.timezone,
			dayEndsAt: riskRuleVersions.dayEndsAt,
			effectiveFrom: riskRuleVersions.effectiveFrom,
		})
		.from(riskRuleVersions)
		.where(ownedRows(userId, portfolioId)(riskRuleVersions));
	return rows.map((row) => ({
		...row,
		rules: storedRiskRulesSchema.parse(row.rules),
	}));
}

/**
 * Reads all trades of the account, not only the period: the day-start
 * balance and the cooldown streak need the earlier trades.
 */
async function loadRuleTrades(userId: string, portfolioId: number) {
	const owned = ownedRows(userId, portfolioId);
	const [tradeRows, flowRows] = await Promise.all([
		db
			.select({
				id: trades.id,
				executionCount: trades.executionCount,
				status: trades.status,
				entryDate: trades.entryDate,
				exitDate: trades.exitDate,
				netPnl: trades.netPnl,
				initialStopPrice: trades.initialStopPrice,
				initialRiskAmount: trades.initialRiskAmount,
				initialRiskPercent: trades.initialRiskPercent,
				riskCurrency: sql<
					string | null
				>`${trades.initialRiskSnapshot}->>'accountCurrency'`,
				riskSource: sql<
					InitialRiskSnapshot["captureSource"]
				>`${trades.initialRiskSnapshot}->>'captureSource'`,
				riskReason: sql<
					InitialRiskSnapshot["unavailableReason"]
				>`${trades.initialRiskSnapshot}->>'unavailableReason'`,
				imported: sql<boolean>`${trades.importHash} is not null`,
			})
			.from(trades)
			.where(and(positionRow, owned(trades))),
		db
			.select({
				occurredAt: cashFlows.occurredAt,
				amount: cashFlows.amount,
				kind: cashFlows.kind,
			})
			.from(cashFlows)
			.where(owned(cashFlows)),
	]);
	return {
		trades: await withRealizations(
			userId,
			tradeRows.map(
				({
					riskCurrency,
					riskSource,
					riskReason,
					initialStopPrice,
					initialRiskAmount,
					initialRiskPercent,
					...trade
				}) => ({
					...trade,
					netPnl: toNumber(trade.netPnl),
					plan: {
						initialStopPrice,
						initialRiskAmount,
						initialRiskPercent,
						initialRiskSnapshot: riskCurrency
							? {
									accountCurrency: riskCurrency,
									captureSource: riskSource,
									unavailableReason: riskReason,
								}
							: null,
					},
				}),
			),
		),
		cashFlows: flowRows.map((flow) => ({
			...flow,
			amount: Number(flow.amount),
		})),
	};
}

/** Null when the account has no rule version. */
export async function loadComplianceHistory(
	userId: string,
	portfolioId: number,
): Promise<ComplianceHistory | null> {
	const account = await requireOwnedPortfolio(userId, portfolioId);
	const versions = await loadRuleVersions(userId, portfolioId);
	if (versions.length === 0) return null;
	const [facts, positions] = await Promise.all([
		loadRuleTrades(userId, portfolioId),
		versions.some(({ rules }) => needsPositions(rules))
			? loadPositions(userId, portfolioId)
			: undefined,
	]);
	return {
		currency: account.currency ?? DEFAULT_CURRENCY,
		versions,
		...facts,
		positions,
	};
}

/** The same facts for an account with or without rules, without the positions: no reader checks those rules. */
export async function loadRuleHistory(
	userId: string,
	portfolioId: number,
): Promise<ComplianceHistory> {
	const account = await requireOwnedPortfolio(userId, portfolioId);
	const [versions, facts] = await Promise.all([
		loadRuleVersions(userId, portfolioId),
		loadRuleTrades(userId, portfolioId),
	]);
	return {
		currency: account.currency ?? DEFAULT_CURRENCY,
		versions,
		...facts,
	};
}
