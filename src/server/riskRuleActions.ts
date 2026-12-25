import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadComplianceHistory } from "@/db/risk-rule-compliance";
import { loadRuleContext } from "@/db/risk-rule-context";
import { appendRiskRuleVersion, loadRiskRules } from "@/db/risk-rules";
import {
	isTradeAttributeFiltered,
	oneAccountScopeSchema,
	toDateRange,
} from "@/lib/analysis-scope";
import { evaluateCompliance } from "@/lib/risk-rule-compliance";
import { evaluateTradeNow } from "@/lib/risk-rule-trade-check";
import { riskRulesInputSchema } from "@/lib/risk-rules";
import { evaluateRuleInsights } from "@/lib/rule-insights";
import { evaluateToday, openInitialRisk } from "@/lib/rule-today";
import { authMiddleware } from "./auth-middleware";

const portfolioIdSchema = z.object({
	portfolioId: z.number().int().positive(),
});

export const getRiskRules = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(portfolioIdSchema)
	.handler(({ data, context }) =>
		loadRiskRules(context.userId, data.portfolioId),
	);

export type RiskRulesState = Awaited<ReturnType<typeof loadRiskRules>>;

export const getRuleContext = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(portfolioIdSchema.extend({ entryDate: z.iso.datetime() }))
	.handler(({ data, context }) =>
		loadRuleContext(context.userId, data.portfolioId, new Date(data.entryDate)),
	);

/** A page that was open before #135 still calls this. Remove it in the release after that one. */
export const getRuleToday = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(portfolioIdSchema)
	.handler(async ({ data, context }) => {
		const history = await loadComplianceHistory(
			context.userId,
			data.portfolioId,
		);
		const today = history && evaluateToday(history, new Date());
		return today && { ...today, openRisk: openInitialRisk(history) };
	});

/** Rules read only the account and the period of the scope. */
export const getRuleCompliance = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(oneAccountScopeSchema)
	.handler(async ({ data, context }) => {
		const history = await loadComplianceHistory(
			context.userId,
			data.portfolioId,
		);
		if (!history) return null;
		return {
			...evaluateCompliance(history, toDateRange(data)),
			scopeIgnored: isTradeAttributeFiltered(data),
		};
	});

/** The Rules page of Insights: the checks of the period, and the limits set now. */
export const getRuleInsights = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(oneAccountScopeSchema)
	.handler(async ({ data, context }) => {
		const [history, { current }] = await Promise.all([
			loadComplianceHistory(context.userId, data.portfolioId),
			loadRiskRules(context.userId, data.portfolioId),
		]);
		if (!history) return null;
		return {
			...evaluateRuleInsights(history, toDateRange(data)),
			currentRules: current?.rules ?? null,
			scopeIgnored: isTradeAttributeFiltered(data),
		};
	});

export type RuleInsightsResult = NonNullable<
	Awaited<ReturnType<typeof getRuleInsights>>
>;

export type RuleComplianceResult = NonNullable<
	Awaited<ReturnType<typeof getRuleCompliance>>
>;

export const getTradeRuleCheckNow = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(portfolioIdSchema.extend({ tradeId: z.number().int().positive() }))
	.handler(async ({ data, context }) => {
		const history = await loadComplianceHistory(
			context.userId,
			data.portfolioId,
		);
		return history && evaluateTradeNow(history, data.tradeId);
	});

export const saveRiskRules = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(portfolioIdSchema.extend({ rules: riskRulesInputSchema }))
	.handler(({ data, context }) =>
		appendRiskRuleVersion(context.userId, data.portfolioId, {
			v: 1,
			...data.rules,
		}),
	);

export const clearRiskRules = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(portfolioIdSchema)
	.handler(({ data, context }) =>
		appendRiskRuleVersion(context.userId, data.portfolioId, { v: 1 }),
	);
