import { relations, sql } from "drizzle-orm";
import {
	type AnyPgColumn,
	boolean,
	check,
	index,
	integer,
	jsonb,
	numeric,
	pgTable,
	serial,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";
import { AccountKind } from "@/lib/account";
import { AccountEntryKind } from "@/lib/account-entry";
import type { ImportedAdjustment } from "@/lib/adjustment-import";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { OverallLimitKind, type OverallLimitStop } from "@/lib/overall-limit";
import type { PlaybookCriterion } from "@/lib/playbook";
import type { PlaybookCheck } from "@/lib/playbook-check";
import type { PnlCalculationSnapshot } from "@/lib/pnl-context";
import type { StoredRuleCheck } from "@/lib/risk-rule-evaluation";
import { type TradeConfidence, type TradeSide, TradeStatus } from "@/lib/trade";
import { BreakevenUnit } from "@/lib/trade-outcome";
import type {
	InitialRiskSnapshot,
	RiskCorrection,
} from "@/lib/trade-risk-schema";

// Better Auth owns user, session, account and verification.
export const user = pgTable("user", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	email: text("email").notNull().unique(),
	emailVerified: boolean("email_verified").default(false).notNull(),
	image: text("image"),
	twoFactorEnabled: boolean("two_factor_enabled").default(false),
	createdAt: timestamp("created_at").defaultNow().notNull(),
	updatedAt: timestamp("updated_at")
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull(),
});

export const twoFactor = pgTable(
	"two_factor",
	{
		id: text("id").primaryKey(),
		secret: text("secret").notNull(),
		backupCodes: text("backup_codes").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		verified: boolean("verified").default(true),
		failedVerificationCount: integer("failed_verification_count").default(0),
		lockedUntil: timestamp("locked_until"),
	},
	(table) => [
		index("twoFactor_secret_idx").on(table.secret),
		index("twoFactor_userId_idx").on(table.userId),
	],
);

export const userOnboarding = pgTable("user_onboarding", {
	userId: text("user_id")
		.primaryKey()
		.references(() => user.id, { onDelete: "cascade" }),
	dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
});

export const session = pgTable(
	"session",
	{
		id: text("id").primaryKey(),
		expiresAt: timestamp("expires_at").notNull(),
		token: text("token").notNull().unique(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.$onUpdate(() => new Date())
			.notNull(),
		ipAddress: text("ip_address"),
		userAgent: text("user_agent"),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
	},
	(table) => [index("session_userId_idx").on(table.userId)],
);

export const account = pgTable(
	"account",
	{
		id: text("id").primaryKey(),
		accountId: text("account_id").notNull(),
		providerId: text("provider_id").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		accessToken: text("access_token"),
		refreshToken: text("refresh_token"),
		idToken: text("id_token"),
		accessTokenExpiresAt: timestamp("access_token_expires_at"),
		refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
		scope: text("scope"),
		password: text("password"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.$onUpdate(() => new Date())
			.notNull(),
	},
	(table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
	"verification",
	{
		id: text("id").primaryKey(),
		identifier: text("identifier").notNull(),
		value: text("value").notNull(),
		expiresAt: timestamp("expires_at").notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at")
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull(),
	},
	(table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const portfolios = pgTable(
	"portfolios",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		description: text("description"),
		reviewTimezone: text("review_timezone"),
		reviewWeekStartsOn: integer("review_week_starts_on").default(1).notNull(),
		/** The hour from 0 to 23 at which a trading day ends, in `reviewTimezone`. */
		dayEndsAt: integer("day_ends_at").default(0).notNull(),
		kind: text("kind").default(AccountKind.Real).notNull(),
		currency: text("currency").default(DEFAULT_CURRENCY),
		// The limits of a prop challenge, in the account currency. The daily limit is a trading rule.
		startingBalance: numeric("starting_balance"),
		overallLossLimit: numeric("overall_loss_limit"),
		profitTarget: numeric("profit_target"),
		overallLimitKind: text("overall_limit_kind")
			.$type<OverallLimitKind>()
			.default(OverallLimitKind.Fixed)
			.notNull(),
		/** Where a limit that moves stops. `overallLimitStopBalance` is only for another balance. */
		overallLimitStop: text("overall_limit_stop").$type<OverallLimitStop>(),
		overallLimitStopBalance: numeric("overall_limit_stop_balance"),
		/** A closed trade whose result before fees is this close to zero counts as breakeven. Null is off. */
		breakevenWithin: numeric("breakeven_within"),
		breakevenUnit: text("breakeven_unit")
			.$type<BreakevenUnit>()
			.default(BreakevenUnit.Amount)
			.notNull(),
		isDefault: boolean("is_default").default(false),
		/** Holds invented trades. The trader can rename it, so the name says nothing. */
		isSample: boolean("is_sample").default(false).notNull(),
		/** The trader no longer uses the account. Its records stay, and `accountInUse` leaves it out of the rest. */
		archivedAt: timestamp("archived_at", { withTimezone: true }),
		createdAt: timestamp("created_at").defaultNow(),
	},
	(table) => [
		check(
			"portfolios_review_week_start",
			sql`${table.reviewWeekStartsOn} in (0, 1)`,
		),
		check("portfolios_day_ends_at", sql`${table.dayEndsAt} between 0 and 23`),
		check(
			"portfolios_overall_limit_kind",
			sql`${table.overallLimitKind} in ('FIXED', 'TRAILING')`,
		),
		check(
			"portfolios_overall_limit_stop",
			sql`${table.overallLimitStop} in ('START', 'BALANCE', 'NEVER')`,
		),
		check(
			"portfolios_overall_limit_trailing",
			sql`${table.overallLimitKind} = 'FIXED' or (${table.overallLimitStop} is not null and (${table.overallLimitStop} <> 'BALANCE' or ${table.overallLimitStopBalance} is not null))`,
		),
		check("portfolios_breakeven_within", sql`${table.breakevenWithin} >= 0`),
		check(
			"portfolios_breakeven_unit",
			sql`${table.breakevenUnit} in ('AMOUNT', 'R')`,
		),
		uniqueIndex("portfolios_user_default_unique")
			.on(table.userId)
			.where(sql`is_default`),
		uniqueIndex("portfolios_user_sample_unique")
			.on(table.userId)
			.where(sql`is_sample`),
	],
);

/**
 * The sample account that made the strategy or the tag. Null when the trader made it, and
 * after the removal of the sample when a trade of another account uses it.
 */
export const sampleAccountId = () =>
	integer("sample_account_id").references(() => portfolios.id, {
		onDelete: "set null",
	});

// Deposits, withdrawals and broker adjustments: balance changes outside a trade.
export const cashFlows = pgTable(
	"cash_flows",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		portfolioId: integer("portfolio_id")
			.notNull()
			.references(() => portfolios.id, {
				onDelete: "cascade",
			}),
		occurredAt: timestamp("occurred_at").notNull(),
		amount: numeric("amount").notNull(),
		kind: text("kind")
			.$type<AccountEntryKind>()
			.default(AccountEntryKind.Deposit)
			.notNull(),
		note: text("note"),
		importHash: text("import_hash").unique(),
		editRevision: integer("edit_revision").default(0).notNull(),
		brokerSource: text("broker_source"),
		brokerAdjustment: jsonb("broker_adjustment").$type<ImportedAdjustment>(),
		createdAt: timestamp("created_at").defaultNow(),
	},
	(t) => [
		index("idx_cash_flows_user").on(t.userId),
		index("idx_cash_flows_date").on(t.occurredAt),
		index("idx_cash_flows_portfolio").on(t.portfolioId),
	],
);

export const trades = pgTable(
	"trades",
	{
		id: serial("id").primaryKey(),
		portfolioId: integer("portfolio_id")
			.notNull()
			.references(() => portfolios.id, {
				onDelete: "cascade",
			}),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),

		symbol: text("symbol").notNull(),
		side: text("side").$type<TradeSide>().notNull(),
		status: text("status").$type<TradeStatus>().default(TradeStatus.Open),

		// numeric, not float, so money keeps exact cents.
		entryDate: timestamp("entry_date").notNull(),
		exitDate: timestamp("exit_date"),
		entryPrice: numeric("entry_price"),
		targetPrice: numeric("target_price"),
		initialStopPrice: numeric("initial_stop_price"),
		initialTargetPrice: numeric("initial_target_price"),
		initialRiskAmount: numeric("initial_risk_amount"),
		initialRiskPercent: numeric("initial_risk_percent"),
		initialRiskSnapshot: jsonb(
			"initial_risk_snapshot",
		).$type<InitialRiskSnapshot>(),
		managementStopPrice: numeric("management_stop_price"),
		riskCorrectionHistory: jsonb("risk_correction_history").$type<
			RiskCorrection[]
		>(),
		exitQuoteToAccountRate: numeric("exit_quote_to_account_rate"),
		pnlCalculationSnapshot: jsonb(
			"pnl_calculation_snapshot",
		).$type<PnlCalculationSnapshot>(),
		exitPrice: numeric("exit_price"),
		quantity: numeric("quantity"),
		fees: numeric("fees").default("0"),

		netPnl: numeric("net_pnl"),
		returnPercent: numeric("return_percent"),

		setupId: integer("setup_id"),
		mistake: text("mistake"),
		confidence: text("confidence").$type<TradeConfidence>(),
		/** 0 to 10: how well the trader carried out the trade, not what it made. */
		executionRating: integer("execution_rating"),
		/** A trader who knows the result rates in another way. Null without a rating. */
		isRatedAfterExit: boolean("is_rated_after_exit"),
		notes: text("notes"),
		screenshots: jsonb("screenshots").$type<string[]>().default([]),

		importHash: text("import_hash").unique(),
		editRevision: integer("edit_revision").default(0).notNull(),
		annotationRevision: integer("annotation_revision").default(0).notNull(),
		reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
		reviewedExecutionFingerprint: text("reviewed_execution_fingerprint"),
		/**
		 * The `editRevision` that the review itself wrote. While the two are equal,
		 * the execution did not change, and the review queue needs no fingerprint.
		 * A write of the execution must raise `editRevision` or clear this value.
		 * It is null for a review from before this column. Then the queue compares the fingerprint.
		 */
		reviewedEditRevision: integer("reviewed_edit_revision"),
		brokerSource: text("broker_source"),
		brokerTicket: text("broker_ticket"),
		brokerProfit: numeric("broker_profit"),
		brokerCommission: numeric("broker_commission"),
		brokerSwap: numeric("broker_swap"),
		brokerCloseReason: text("broker_close_reason"),
		playbookCheck: jsonb("playbook_check").$type<PlaybookCheck>(),
		clientDraftId: uuid("client_draft_id"),
		// Reserved for the entry rule check of issue #19; no code writes it yet.
		ruleCheck: jsonb("rule_check").$type<StoredRuleCheck>(),
		executionCount: integer("execution_count").default(0).notNull(),
		groupedIntoId: integer("grouped_into_id").references(
			(): AnyPgColumn => trades.id,
		),
		/** When the trader deleted it. The trade stays in the bin for `TRADE_BIN_DAYS`. */
		deletedAt: timestamp("deleted_at", { withTimezone: true }),
	},
	(t) => [
		index("idx_trades_user").on(t.userId),
		index("idx_trades_date").on(t.entryDate),
		index("idx_trades_portfolio").on(t.portfolioId),
		index("idx_trades_portfolio_entry").on(
			t.portfolioId,
			t.entryDate.desc().nullsLast(),
			t.id.desc().nullsFirst(),
		),
		uniqueIndex("trades_user_client_draft_unique")
			.on(t.userId, t.clientDraftId)
			.where(sql`${t.clientDraftId} IS NOT NULL`),
		index("idx_trades_grouped_into")
			.on(t.groupedIntoId)
			.where(sql`${t.groupedIntoId} IS NOT NULL`),
		index("idx_trades_deleted")
			.on(t.deletedAt)
			.where(sql`${t.deletedAt} IS NOT NULL`),
	],
);

export const strategies = pgTable(
	"strategies",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		description: text("description"),
		criteria: jsonb("criteria")
			.$type<PlaybookCriterion[]>()
			.default([])
			.notNull(),
		riskGuidance: text("risk_guidance"),
		criteriaVersion: integer("criteria_version").default(1).notNull(),
		archivedAt: timestamp("archived_at", { withTimezone: true }),
		sampleAccountId: sampleAccountId(),
	},
	(t) => [
		index("idx_strategies_sample_account")
			.on(t.sampleAccountId)
			.where(sql`${t.sampleAccountId} IS NOT NULL`),
	],
);

export const userRelations = relations(user, ({ many }) => ({
	sessions: many(session),
	accounts: many(account),
	portfolios: many(portfolios),
	trades: many(trades),
	strategies: many(strategies),
	cashFlows: many(cashFlows),
}));

export const cashFlowRelations = relations(cashFlows, ({ one }) => ({
	user: one(user, {
		fields: [cashFlows.userId],
		references: [user.id],
	}),
	portfolio: one(portfolios, {
		fields: [cashFlows.portfolioId],
		references: [portfolios.id],
	}),
}));

export const sessionRelations = relations(session, ({ one }) => ({
	user: one(user, {
		fields: [session.userId],
		references: [user.id],
	}),
}));

export const accountRelations = relations(account, ({ one }) => ({
	user: one(user, {
		fields: [account.userId],
		references: [user.id],
	}),
}));

export const portfolioRelations = relations(portfolios, ({ one, many }) => ({
	user: one(user, {
		fields: [portfolios.userId],
		references: [user.id],
	}),
	trades: many(trades),
	cashFlows: many(cashFlows),
}));

export const tradeRelations = relations(trades, ({ one }) => ({
	portfolio: one(portfolios, {
		fields: [trades.portfolioId],
		references: [portfolios.id],
	}),
	user: one(user, {
		fields: [trades.userId],
		references: [user.id],
	}),
	strategy: one(strategies, {
		fields: [trades.setupId],
		references: [strategies.id],
	}),
}));

export const strategyRelations = relations(strategies, ({ one, many }) => ({
	user: one(user, {
		fields: [strategies.userId],
		references: [user.id],
	}),
	trades: many(trades, { relationName: "strategy" }),
}));
