import { createServerFn } from "@tanstack/react-start";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { newIds } from "@/db/new-ids";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { tradeTemplateDefaults, tradeTemplates } from "@/db/schema";
import { loadTradeTemplates, setDefaultTemplate } from "@/db/trade-templates";
import { isUniqueViolation } from "@/db/unique-violation";
import {
	filledParts,
	TRADE_TEMPLATE_LIMIT,
	tradeTemplateNameSchema,
	tradeTemplateValuesSchema,
} from "@/lib/trade-template";
import { authMiddleware } from "./auth-middleware";

const DUPLICATE_NAME = "A template with this name already exists.";
const NOT_FOUND = "Template not found.";

const idSchema = z.number().int().positive();
const templateIdSchema = z.object({ id: idSchema });

const ownedTemplate = (userId: string, id: number) =>
	and(eq(tradeTemplates.id, id), eq(tradeTemplates.userId, userId));

export const getTradeTemplates = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(({ context }) => loadTradeTemplates(context.userId));

/** Saves parts of a form that is open for `portfolioId`. In the sample account, the template stays there. */
export const createTradeTemplate = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			name: tradeTemplateNameSchema,
			values: tradeTemplateValuesSchema.refine(
				(values) => filledParts(values).length > 0,
				"Choose at least one part of the form.",
			),
			portfolioId: idSchema,
			isDefault: z.boolean(),
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const { name, values, portfolioId, isDefault } = data;
		const [portfolio, [{ total }], [id]] = await Promise.all([
			requireOwnedPortfolio(userId, portfolioId),
			db
				.select({ total: count() })
				.from(tradeTemplates)
				.where(eq(tradeTemplates.userId, userId)),
			newIds("trade_templates", 1),
		]);
		if (total >= TRADE_TEMPLATE_LIMIT)
			throw new Error(
				`You can save up to ${TRADE_TEMPLATE_LIMIT} templates. Delete one first.`,
			);
		const sampleAccountId = portfolio.isSample ? portfolio.id : null;
		try {
			await db.batch([
				db
					.insert(tradeTemplates)
					.values({ id, userId, name, values, sampleAccountId }),
				...(isDefault ? [setDefaultTemplate(userId, portfolioId, id)] : []),
			]);
		} catch (error) {
			if (isUniqueViolation(error)) throw new Error(DUPLICATE_NAME);
			throw error;
		}
		return { id };
	});

export const renameTradeTemplate = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(templateIdSchema.extend({ name: tradeTemplateNameSchema }))
	.handler(async ({ data, context }) => {
		try {
			const [template] = await db
				.update(tradeTemplates)
				.set({ name: data.name })
				.where(ownedTemplate(context.userId, data.id))
				.returning({ id: tradeTemplates.id });
			if (!template) throw new Error(NOT_FOUND);
			return template;
		} catch (error) {
			if (isUniqueViolation(error)) throw new Error(DUPLICATE_NAME);
			throw error;
		}
	});

export const deleteTradeTemplate = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(templateIdSchema)
	.handler(async ({ data, context }) => {
		const deleted = await db
			.delete(tradeTemplates)
			.where(ownedTemplate(context.userId, data.id))
			.returning({ id: tradeTemplates.id });
		if (!deleted.length) throw new Error(NOT_FOUND);
		return { success: true };
	});

/** Null takes the default away, so a new trade of the account starts empty. */
export const setAccountTemplate = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({ portfolioId: idSchema, templateId: idSchema.nullable() }),
	)
	.handler(async ({ data: { portfolioId, templateId }, context }) => {
		const { userId } = context;
		await requireOwnedPortfolio(userId, portfolioId);
		if (templateId === null) {
			await db
				.delete(tradeTemplateDefaults)
				.where(eq(tradeTemplateDefaults.portfolioId, portfolioId));
			return { success: true };
		}
		const { rows } = await setDefaultTemplate(userId, portfolioId, templateId);
		if (!rows.length) throw new Error(NOT_FOUND);
		return { success: true };
	});
