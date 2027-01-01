import { createServerFn } from "@tanstack/react-start";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { loadAccountBalances } from "@/db/account-balances";
import { loadCurrencyUse, saveAccount } from "@/db/account-currency";
import { ensureDefaultPortfolio } from "@/db/portfolios";
import { removeSample } from "@/db/sample-account";
import { portfolios, trades } from "@/db/schema";
import { liveTrade } from "@/db/trade-filter";
import { AccountKind } from "@/lib/account";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import {
	isLimitInsideBalance,
	LIMIT_ABOVE_BALANCE,
	type PropLimits,
	propLimitsShape,
} from "@/lib/prop-limits";
import { type BreakevenSetting, breakevenShape } from "@/lib/trade-outcome";
import { authMiddleware } from "./auth-middleware";

export type AccountRecord = {
	id: number;
	name: string;
	description: string | null;
	kind: AccountKind;
	currency: string;
	isDefault: boolean;
	/** Holds invented trades, and no total of another account counts them. */
	isSample: boolean;
	/** Set while the account is archived. */
	archivedAt: string | null;
	reviewTimezone: string | null;
	/** The hour at which a trading day ends, in `reviewTimezone`. */
	dayEndsAt: number;
	/** 0 is Sunday. */
	weekStartsOn: number;
	tradeCount: number;
	/** Deposits minus withdrawals, plus trading P&L and broker adjustments. */
	balance: number;
} & PropLimits &
	BreakevenSetting;

type AccountDetails = Omit<AccountRecord, "tradeCount" | "balance">;

type AccountFields = Pick<
	typeof portfolios.$inferSelect,
	| "id"
	| "name"
	| "description"
	| "kind"
	| "currency"
	| "isDefault"
	| "isSample"
	| "archivedAt"
	| "reviewTimezone"
	| "dayEndsAt"
	| "reviewWeekStartsOn"
	| keyof PropLimits
	| keyof BreakevenSetting
>;

function toAccountDetails(row: AccountFields): AccountDetails {
	return {
		id: row.id,
		name: row.name,
		description: row.description,
		kind: row.kind === AccountKind.Demo ? AccountKind.Demo : AccountKind.Real,
		currency: row.currency ?? DEFAULT_CURRENCY,
		isDefault: row.isDefault ?? false,
		isSample: row.isSample,
		archivedAt: row.archivedAt?.toISOString() ?? null,
		reviewTimezone: row.reviewTimezone,
		dayEndsAt: row.dayEndsAt,
		weekStartsOn: row.reviewWeekStartsOn,
		startingBalance: row.startingBalance,
		overallLossLimit: row.overallLossLimit,
		profitTarget: row.profitTarget,
		breakevenWithin: row.breakevenWithin,
		breakevenUnit: row.breakevenUnit,
	};
}

async function readAccounts(userId: string): Promise<AccountRecord[]> {
	const [rows, balances] = await Promise.all([
		db
			.select({
				id: portfolios.id,
				name: portfolios.name,
				description: portfolios.description,
				kind: portfolios.kind,
				currency: portfolios.currency,
				isDefault: portfolios.isDefault,
				isSample: portfolios.isSample,
				archivedAt: portfolios.archivedAt,
				reviewTimezone: portfolios.reviewTimezone,
				dayEndsAt: portfolios.dayEndsAt,
				reviewWeekStartsOn: portfolios.reviewWeekStartsOn,
				startingBalance: portfolios.startingBalance,
				overallLossLimit: portfolios.overallLossLimit,
				profitTarget: portfolios.profitTarget,
				breakevenWithin: portfolios.breakevenWithin,
				breakevenUnit: portfolios.breakevenUnit,
				tradeCount: count(trades.id),
			})
			.from(portfolios)
			.leftJoin(trades, and(liveTrade, eq(trades.portfolioId, portfolios.id)))
			.where(eq(portfolios.userId, userId))
			.groupBy(portfolios.id)
			.orderBy(desc(portfolios.isDefault), asc(portfolios.id)),
		loadAccountBalances(userId),
	]);
	return rows.map((row) => ({
		...toAccountDetails(row),
		tradeCount: row.tradeCount,
		balance: balances.get(row.id) ?? 0,
	}));
}

/** A read with no side effects. `useAccounts` calls `ensureDefaultAccount` when no account is the default. */
export const getAccounts = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(
		async ({ context }): Promise<AccountRecord[]> =>
			readAccounts(context.userId),
	);

export const ensureDefaultAccount = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.handler(async ({ context }): Promise<AccountRecord[]> => {
		await ensureDefaultPortfolio(context.userId);
		const accounts = await readAccounts(context.userId);
		// A concurrent delete can remove the account that the repair chose.
		if (!accounts.some((account) => account.isDefault)) {
			throw new Error("Could not set a default account. Reload the page.");
		}
		return accounts;
	});

const accountDetailsSchema = z.object({
	name: z.string().trim().min(1).max(64),
	description: z.string().trim().max(500),
	kind: z.enum([AccountKind.Real, AccountKind.Demo]),
	currency: z.string().trim().length(3).toUpperCase(),
	...propLimitsShape,
	...breakevenShape,
});

export const createAccount = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		accountDetailsSchema.refine(isLimitInsideBalance, LIMIT_ABOVE_BALANCE),
	)
	.handler(async ({ data, context }): Promise<AccountDetails> => {
		const { userId } = context;

		const [created] = await db
			.insert(portfolios)
			.values({
				userId,
				name: data.name,
				description: data.description || null,
				kind: data.kind,
				currency: data.currency,
				startingBalance: data.startingBalance,
				overallLossLimit: data.overallLossLimit,
				profitTarget: data.profitTarget,
				breakevenWithin: data.breakevenWithin,
				breakevenUnit: data.breakevenUnit,
				isDefault: false,
			})
			.returning();

		return toAccountDetails(created);
	});

const updateAccountSchema = accountDetailsSchema
	.partial()
	.extend({
		id: z.number().int().positive(),
		/** The trader confirmed that the amounts already are in `currency`. */
		isCurrencyRename: z.boolean().default(false),
	})
	.refine(isLimitInsideBalance, LIMIT_ABOVE_BALANCE);

export const updateAccount = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(updateAccountSchema)
	.handler(async ({ data, context }): Promise<AccountDetails> => {
		const { userId } = context;

		const patch: Parameters<typeof saveAccount>[1] = {};
		if (data.name !== undefined) patch.name = data.name;
		if (data.description !== undefined)
			patch.description = data.description || null;
		if (data.kind !== undefined) patch.kind = data.kind;
		// A client from before these fields leaves them out, and that must not clear them.
		if (data.startingBalance !== undefined)
			patch.startingBalance = data.startingBalance;
		if (data.overallLossLimit !== undefined)
			patch.overallLossLimit = data.overallLossLimit;
		if (data.profitTarget !== undefined) patch.profitTarget = data.profitTarget;
		if (data.breakevenWithin !== undefined)
			patch.breakevenWithin = data.breakevenWithin;
		if (data.breakevenUnit !== undefined)
			patch.breakevenUnit = data.breakevenUnit;

		const updated = await saveAccount(
			{ userId, portfolioId: data.id },
			patch,
			data.currency
				? { to: data.currency, isRename: data.isCurrencyRename }
				: undefined,
		);
		return toAccountDetails(updated);
	});

/** What fixes the currency of an account, and what stops a change to `currency`. */
export const getCurrencyUse = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			id: z.number().int().positive(),
			currency: accountDetailsSchema.shape.currency.optional(),
		}),
	)
	.handler(({ data, context }) =>
		loadCurrencyUse(
			{ userId: context.userId, portfolioId: data.id },
			data.currency,
		),
	);

const deleteAccountSchema = z.object({
	id: z.number().int().positive(),
	confirmName: z.string().min(1),
});

export const deleteAccount = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(deleteAccountSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;

		const [account] = await db
			.select()
			.from(portfolios)
			.where(and(eq(portfolios.id, data.id), eq(portfolios.userId, userId)));

		if (!account) throw new Error("Account not found.");
		if (account.name !== data.confirmName) {
			throw new Error("Account name does not match.");
		}
		if (account.isSample) {
			await removeSample(userId);
			return { success: true };
		}

		const results = await db.batch([
			db.execute(
				sql`select id from portfolios where id=${data.id} and user_id=${userId} order by id for update`,
			),
			db.execute(
				sql`select id from trades where portfolio_id=${data.id} and user_id=${userId} order by id for update`,
			),
			db.execute(
				sql`select id from cash_flows where portfolio_id=${data.id} and user_id=${userId} order by id for update`,
			),
			db.execute(
				sql`delete from review_periods where portfolio_id=${data.id} and user_id=${userId} and exists(select 1 from portfolios where id=${data.id} and user_id=${userId} and name=${data.confirmName})`,
			),
			db
				.delete(portfolios)
				.where(
					and(
						eq(portfolios.id, data.id),
						eq(portfolios.userId, userId),
						eq(portfolios.name, data.confirmName),
					),
				)
				.returning({ id: portfolios.id }),
		]);
		if (!results[4].length)
			throw new Error("The account changed. Reload before deleting it.");

		// A failed promotion after deletion leaves no default; useAccounts then calls ensureDefaultAccount.
		if (account.isDefault) await ensureDefaultPortfolio(userId);

		return { success: true };
	});
