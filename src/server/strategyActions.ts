import { createServerFn } from "@tanstack/react-start";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { loadTradeChecks, withNotes } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import { loadClosedStrategyScope } from "@/db/closed-scope";
import { loadStrategyChecks } from "@/db/playbook-checks";
import { strategies } from "@/db/schema";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { summarizeAdherence } from "@/lib/group-summary";
import {
	averageR,
	byResult,
	insightGroups,
	latestTrades,
	spreadOfR,
	toListedTrade,
} from "@/lib/insight-groups";
import { playbookFieldsSchema } from "@/lib/playbook";
import { PlanAdherence } from "@/lib/playbook-check";
import { conditionResults } from "@/lib/strategy-conditions";
import { authMiddleware } from "./auth-middleware";

const LATEST_TRADES = 8;

const strategyIdSchema = z.object({ id: z.number() });

export const getStrategies = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		const { userId } = context;
		return db.select().from(strategies).where(eq(strategies.userId, userId));
	});

/** Every closed trade of the strategy in the scope, so it does not depend on journal pages. Without dates, the scope is all time. The journal filter gives the same buckets. */
export const getStrategyPerformance = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		analysisScopeSchema.extend({ strategyId: z.number().int().positive() }),
	)
	.handler(async ({ data: { strategyId, ...scope }, context }) => {
		const { userId } = context;
		const resolved = await resolveAccounts(userId, scope);
		const [closed, checks, playbookChecks, [strategy]] = await Promise.all([
			loadClosedStrategyScope(userId, scope, strategyId),
			loadTradeChecks(userId, resolved),
			loadStrategyChecks(
				userId,
				resolved.map(({ portfolioId }) => portfolioId),
				strategyId,
			),
			db
				.select({ criteria: strategies.criteria })
				.from(strategies)
				.where(
					and(eq(strategies.id, strategyId), eq(strategies.userId, userId)),
				),
		]);
		const latest = await withNotes(userId, latestTrades(closed, LATEST_TRADES));
		return {
			...summarizeAdherence(
				closed.map(({ id, netPnl, outcome }) => ({
					netPnl,
					outcome,
					adherence: checks.adherence.get(id) ?? PlanAdherence.Unchecked,
				})),
			),
			avgR: averageR(closed),
			conditions: conditionResults(
				strategy?.criteria ?? [],
				strategyId,
				closed.map(({ id, netPnl, outcome }) => ({
					netPnl,
					outcome,
					playbookCheck: playbookChecks.get(id) ?? null,
				})),
			),
			latest: latest.map(toListedTrade),
			spread: spreadOfR(closed),
			bySymbol: insightGroups(
				closed,
				(trade) => trade.symbol,
				(key) => key,
			).sort(byResult),
		};
	});

export type StrategyPerformanceResult = Awaited<
	ReturnType<typeof getStrategyPerformance>
>;

export const createStrategy = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(playbookFieldsSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const [strategy] = await db
			.insert(strategies)
			.values({ ...data, riskGuidance: data.riskGuidance || null, userId })
			.returning();
		return strategy;
	});

export const updateStrategy = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(playbookFieldsSchema.extend(strategyIdSchema.shape))
	.handler(async ({ data: { id, ...fields }, context }) => {
		const { userId } = context;
		const riskGuidance = fields.riskGuidance || null;
		const [strategy] = await db
			.update(strategies)
			.set({
				...fields,
				riskGuidance,
				criteriaVersion: sql`CASE WHEN ${strategies.criteria} IS DISTINCT FROM ${JSON.stringify(fields.criteria)}::jsonb OR ${strategies.riskGuidance} IS DISTINCT FROM ${riskGuidance} THEN ${strategies.criteriaVersion} + 1 ELSE ${strategies.criteriaVersion} END`,
			})
			.where(and(eq(strategies.id, id), eq(strategies.userId, userId)))
			.returning();
		if (!strategy) throw new Error("Strategy not found");
		return strategy;
	});

export const archiveStrategy = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(strategyIdSchema.extend({ archived: z.boolean() }))
	.handler(async ({ data: { id, archived }, context }) => {
		const { userId } = context;
		const [strategy] = await db
			.update(strategies)
			.set({
				archivedAt: archived
					? sql`COALESCE(${strategies.archivedAt}, now())`
					: null,
			})
			.where(and(eq(strategies.id, id), eq(strategies.userId, userId)))
			.returning();
		if (!strategy) throw new Error("Strategy not found");
		return strategy;
	});

/** A used strategy is archived, not deleted, so its trades keep their history. */
export const deleteStrategy = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(strategyIdSchema)
	.handler(async ({ data: { id }, context }) => {
		const { userId } = context;
		const results = await db.batch([
			db.execute(
				sql`SELECT id FROM portfolios WHERE user_id=${userId} ORDER BY id FOR UPDATE`,
			),
			db.execute(
				sql`SELECT id FROM trades WHERE user_id=${userId} AND setup_id=${id} ORDER BY id FOR UPDATE`,
			),
			db.execute(
				sql`WITH owned AS (SELECT id FROM strategies WHERE id=${id} AND user_id=${userId}), used AS (SELECT count(*)::int AS n FROM trades WHERE setup_id=${id} AND user_id=${userId} AND deleted_at IS NULL), deleted AS (DELETE FROM strategies WHERE id IN (SELECT id FROM owned) AND (SELECT n FROM used)=0 RETURNING id) SELECT (SELECT count(*) FROM owned)::int AS owned, (SELECT n FROM used) AS used`,
			),
		]);
		const [{ owned, used }] = results[2].rows as {
			owned: number;
			used: number;
		}[];
		if (!owned) throw new Error("Strategy not found");
		return { deleted: !used, usedBy: used };
	});
