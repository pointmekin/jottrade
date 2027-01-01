import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { propEntries } from "@/db/schema";
import { toDayKey } from "@/lib/date";
import {
	isPropAccount,
	type PropEntryInput,
	type PropEntryRecord,
	propEntrySchema,
} from "@/lib/prop-entry";
import { authMiddleware } from "./auth-middleware";

/** The latest day on earth. The form checks the day of the device. */
const entrySchema = propEntrySchema(() =>
	toDayKey(new Date(), "Pacific/Kiritimati"),
);
const idSchema = z.object({ id: z.number().int().positive() });

const toRow = ({ amount, note, ...entry }: PropEntryInput) => ({
	...entry,
	amount: amount.toFixed(2),
	note: note || null,
});

/** The entries of every account, also of one that has no prop limits now. */
export const getPropEntries = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }): Promise<PropEntryRecord[]> => {
		const rows = await db
			.select({
				id: propEntries.id,
				portfolioId: propEntries.portfolioId,
				kind: propEntries.kind,
				occurredOn: propEntries.occurredOn,
				amount: propEntries.amount,
				currency: propEntries.currency,
				note: propEntries.note,
			})
			.from(propEntries)
			.where(eq(propEntries.userId, context.userId))
			.orderBy(desc(propEntries.occurredOn), desc(propEntries.id));
		return rows.map((row) => ({ ...row, amount: Number(row.amount) }));
	});

export const addPropEntry = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(entrySchema.extend({ portfolioId: z.number().int().positive() }))
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const { portfolioId, ...entry } = data;
		const account = await requireOwnedPortfolio(userId, portfolioId);
		if (!isPropAccount(account))
			throw new Error(
				"Fees and payouts belong to a prop challenge account. Add its limits first.",
			);
		const [created] = await db
			.insert(propEntries)
			.values({ ...toRow(entry), userId, portfolioId })
			.returning({ id: propEntries.id });
		return created;
	});

const ownedEntry = (userId: string, id: number) =>
	and(eq(propEntries.id, id), eq(propEntries.userId, userId));

const GONE = "This entry was removed. Reload the page.";

export const updatePropEntry = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(entrySchema.extend(idSchema.shape))
	.handler(async ({ data, context }) => {
		const { id, ...entry } = data;
		const [updated] = await db
			.update(propEntries)
			.set(toRow(entry))
			.where(ownedEntry(context.userId, id))
			.returning({ id: propEntries.id });
		if (!updated) throw new Error(GONE);
		return updated;
	});

export const deletePropEntry = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(idSchema)
	.handler(async ({ data, context }) => {
		const [deleted] = await db
			.delete(propEntries)
			.where(ownedEntry(context.userId, data.id))
			.returning({ id: propEntries.id });
		if (!deleted) throw new Error(GONE);
		return deleted;
	});
