import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { loadTradeChecks } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import { loadClosedAccounts } from "@/db/closed-scope";
import { strategies } from "@/db/schema";
import { loadTagsByTrade } from "@/db/trade-tags";
import { isAccountGroup } from "@/lib/account-scope";
import { mergeCurves } from "@/lib/account-totals";
import { analysisScopeSchema, toDateRange } from "@/lib/analysis-scope";
import { realizedAt, summarizeTrades } from "@/lib/analytics";
import { hourLabel, WEEKDAY_NAMES, zonedHour } from "@/lib/date";
import {
	countChecked,
	countTagged,
	summarizeCheckGroups,
	summarizeGroup,
	summarizeGroups,
	summarizeTagGroups,
} from "@/lib/group-summary";
import { sessionFindings, sizingAfterLoss, tagFindings } from "@/lib/insights";
import { NO_STRATEGY } from "@/lib/journal-search";
import { PLAN_ADHERENCE_LABEL, PlanAdherence } from "@/lib/playbook-check";
import {
	computeAvgHoldTime,
	computeMaxDrawdown,
	computePayoffRatio,
	computeSharpe,
	type SharpeResult,
} from "@/lib/risk-metrics";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";
import { RULE_CHECK_GROUP_TEXT } from "@/lib/rule-check-text";
import { tradingDay, tradingWeekday } from "@/lib/trading-day";
import { authMiddleware } from "./auth-middleware";

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
const TOP_GROUPS = 10;

const NO_SHARPE: SharpeResult = { value: null, days: 0 };

/**
 * The figures that need the balance. A return on the balance has no clear
 * meaning for several accounts, because an account without its deposits would
 * change it. So a group has only the fall in money, on the line of all accounts.
 */
function balanceRisk(
	accounts: Awaited<ReturnType<typeof loadClosedAccounts>>["accounts"],
	isGroup: boolean,
) {
	const curves = accounts.map(({ scope, history }) =>
		summarizeTrades(
			history.trades,
			history.cashFlows,
			toDateRange(scope),
			scope,
		),
	);
	const equityCurve = mergeCurves(
		curves.map(({ stats, equityCurve: points }) => ({
			opening: stats.openingBalance,
			points,
		})),
	);
	const firstDepositDay = isGroup ? null : curves[0].firstDepositDay;
	const maxDrawdown = computeMaxDrawdown(equityCurve, firstDepositDay);
	if (isGroup)
		return {
			sharpe: NO_SHARPE,
			maxDrawdown: { ...maxDrawdown, percent: null, percentDays: null },
		};
	const [{ scope }] = accounts;
	const { to } = toDateRange(scope);
	const now = new Date();
	const windowEnd = to && to < now ? to : now;
	return {
		sharpe: computeSharpe(equityCurve, tradingDay(windowEnd, scope)),
		maxDrawdown,
	};
}

export const getAdvancedAnalytics = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const resolved = await resolveAccounts(userId, data);
		const [{ accounts, closed, currency }, userStrategies, checks] =
			await Promise.all([
				loadClosedAccounts(userId, data.portfolioId, resolved),
				db.select().from(strategies).where(eq(strategies.userId, userId)),
				loadTradeChecks(userId, resolved),
			]);
		const pnlOf = (trade: (typeof closed)[number]) => trade.netPnl;
		const isGroup = isAccountGroup(data.portfolioId);

		const riskMetrics = {
			closedTrades: closed.length,
			...balanceRisk(accounts, isGroup),
			payoff: computePayoffRatio(closed),
			holdTime: computeAvgHoldTime(closed),
		};

		const strategyNames = new Map(userStrategies.map((s) => [s.id, s.name]));
		const byStrategy = Array.from(
			summarizeGroups(closed, (trade) => trade.setupId, pnlOf),
			([setupId, summary]) => ({
				key: setupId === null ? NO_STRATEGY : String(setupId),
				name:
					setupId === null
						? "Unassigned"
						: (strategyNames.get(setupId) ?? "Unknown"),
				...summary,
			}),
		);

		const bySymbol = Array.from(
			summarizeGroups(closed, (trade) => trade.symbol, pnlOf),
			([name, summary]) => ({ key: name, name, ...summary }),
		)
			.sort((a, b) => b.count - a.count)
			.slice(0, TOP_GROUPS);

		const dayGroups = summarizeGroups(
			closed,
			(trade) => tradingWeekday(realizedAt(trade), trade.clock),
			pnlOf,
		);
		const byDayOfWeek = MONDAY_FIRST.map((day) => ({
			key: String(day),
			name: WEEKDAY_NAMES[day],
			...(dayGroups.get(day) ?? summarizeGroup([])),
		}));

		const byHour = Array.from(
			summarizeGroups(
				closed,
				(trade) => zonedHour(trade.entryDate, trade.clock.timeZone),
				pnlOf,
			),
		)
			.sort(([a], [b]) => a - b)
			.map(([hour, summary]) => ({
				key: String(hour),
				name: hourLabel(hour),
				...summary,
			}));

		// Under a tag filter, a tag bar would not open the same trades as its drill-down.
		const tagsByTrade = data.tagIds?.length
			? new Map()
			: await loadTagsByTrade(
					userId,
					closed.map((trade) => trade.id),
				);
		const byTag = summarizeTagGroups(closed, tagsByTrade)
			.sort((a, b) => b.count - a.count)
			.slice(0, TOP_GROUPS);

		const byAdherence = summarizeCheckGroups(
			closed,
			checks.adherence,
			PLAN_ADHERENCE_LABEL,
			PlanAdherence.Unchecked,
		);
		const byRuleCheck = summarizeCheckGroups(
			closed,
			checks.ruleCheck,
			RULE_CHECK_GROUP_TEXT,
			RuleOutcome.NotSet,
		);

		const insightCoverage = {
			tagged: data.tagIds?.length ? null : countTagged(closed, tagsByTrade),
			planChecked: countChecked(
				closed,
				checks.adherence,
				PlanAdherence.Unchecked,
			),
			ruleChecked: countChecked(closed, checks.ruleCheck, RuleOutcome.NotSet),
		};

		const scopeSummary = summarizeGroup(closed.map(pnlOf));
		const findings = {
			scope: { count: scopeSummary.count, avgPnl: scopeSummary.avgPnl },
			tags: tagFindings(byTag, scopeSummary),
			// Accounts of different sizes risk different amounts, so their mix would decide the medians.
			sizing: isGroup
				? null
				: sizingAfterLoss(accounts[0].history.trades, closed, currency),
			sessions: sessionFindings(closed, scopeSummary),
		};

		return {
			riskMetrics,
			insightCoverage,
			findings,
			byStrategy,
			bySymbol,
			byTag,
			byAdherence,
			byRuleCheck,
			byDayOfWeek,
			byHour,
		};
	});
