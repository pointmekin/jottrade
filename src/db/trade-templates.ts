import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { tradeTemplateDefaults, tradeTemplates } from "@/db/schema";
import {
	type TradeTemplate,
	tradeTemplateValuesSchema,
} from "@/lib/trade-template";

export async function loadTradeTemplates(
	userId: string,
): Promise<TradeTemplate[]> {
	const [rows, defaults] = await Promise.all([
		db
			.select({
				id: tradeTemplates.id,
				name: tradeTemplates.name,
				values: tradeTemplates.values,
				sampleAccountId: tradeTemplates.sampleAccountId,
			})
			.from(tradeTemplates)
			.where(eq(tradeTemplates.userId, userId))
			.orderBy(asc(sql`lower(${tradeTemplates.name})`)),
		db
			.select({
				portfolioId: tradeTemplateDefaults.portfolioId,
				templateId: tradeTemplateDefaults.templateId,
			})
			.from(tradeTemplateDefaults)
			.innerJoin(
				tradeTemplates,
				and(
					eq(tradeTemplates.id, tradeTemplateDefaults.templateId),
					eq(tradeTemplates.userId, userId),
				),
			),
	]);
	return rows.map((row) => ({
		...row,
		// A template that the form can no longer read keeps its name, so the trader can delete it.
		values: tradeTemplateValuesSchema.safeParse(row.values).data ?? {},
		defaultAccountIds: defaults
			.filter(({ templateId }) => templateId === row.id)
			.map(({ portfolioId }) => portfolioId),
	}));
}

/** Gives no row when the account or the template is of another user, or when only one of them is of the sample. */
export const setDefaultTemplate = (
	userId: string,
	portfolioId: number,
	templateId: number,
) =>
	db.execute<{ template_id: number }>(
		sql`INSERT INTO trade_template_defaults (portfolio_id, template_id) SELECT p.id, t.id FROM portfolios p JOIN trade_templates t ON t.user_id = p.user_id AND t.sample_account_id IS NOT DISTINCT FROM CASE WHEN p.is_sample THEN p.id END WHERE p.id = ${portfolioId} AND p.user_id = ${userId} AND t.id = ${templateId} ON CONFLICT (portfolio_id) DO UPDATE SET template_id = excluded.template_id RETURNING template_id`,
	);
