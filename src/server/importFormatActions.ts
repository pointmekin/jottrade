import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { importFormats } from "@/db/schema";
import { isUniqueViolation } from "@/db/unique-violation";
import {
	csvFormatSchema,
	FORMAT_LIMIT,
	formatNameSchema,
	hasSameColumns,
} from "@/lib/csv-format";
import { authMiddleware } from "./auth-middleware";

const DUPLICATE_NAME = "Another matching has this name. Choose another name.";
const NOT_FOUND = "This matching is not there any more.";
const COLUMNS = {
	id: importFormats.id,
	name: importFormats.name,
	format: importFormats.format,
};
const idSchema = z.object({ id: z.number().int().positive() });

const ownedFormat = (userId: string, id: number) =>
	and(eq(importFormats.id, id), eq(importFormats.userId, userId));

export const getImportFormats = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(({ context }) =>
		db
			.select(COLUMNS)
			.from(importFormats)
			.where(eq(importFormats.userId, context.userId))
			.orderBy(asc(sql`lower(${importFormats.name})`)),
	);

/** The same name and the same columns replace a matching. The same name with other columns is refused. */
export const saveImportFormat = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(z.object({ name: formatNameSchema, format: csvFormatSchema }))
	.handler(async ({ data: { name, format }, context }) => {
		const { userId } = context;
		const saved = await db
			.select(COLUMNS)
			.from(importFormats)
			.where(eq(importFormats.userId, userId));
		const same = saved.find((item) => item.name === name);
		if (same && !hasSameColumns(same.format.labels, format.labels))
			throw new Error(DUPLICATE_NAME);
		if (!same && saved.length >= FORMAT_LIMIT)
			throw new Error(
				`You can save up to ${FORMAT_LIMIT} matchings. Delete one first.`,
			);
		const [row] = await db
			.insert(importFormats)
			.values({ userId, name, format })
			.onConflictDoUpdate({
				target: [importFormats.userId, importFormats.name],
				set: { format, updatedAt: new Date() },
			})
			.returning(COLUMNS);
		return row;
	});

export const renameImportFormat = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(idSchema.extend({ name: formatNameSchema }))
	.handler(async ({ data, context }) => {
		try {
			const [row] = await db
				.update(importFormats)
				.set({ name: data.name })
				.where(ownedFormat(context.userId, data.id))
				.returning(COLUMNS);
			if (!row) throw new Error(NOT_FOUND);
			return row;
		} catch (error) {
			if (isUniqueViolation(error)) throw new Error(DUPLICATE_NAME);
			throw error;
		}
	});

export const deleteImportFormat = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(idSchema)
	.handler(async ({ data, context }) => {
		const deleted = await db
			.delete(importFormats)
			.where(ownedFormat(context.userId, data.id))
			.returning({ id: importFormats.id });
		if (!deleted.length) throw new Error(NOT_FOUND);
		return { success: true };
	});
