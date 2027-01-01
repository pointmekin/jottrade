import { and, eq, getTableColumns, isNull, type SQL, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
	inCurrency,
	lockPortfolioInCurrency,
	requireOwnedPortfolio,
} from "@/db/portfolios";
import { executionFingerprintSql } from "@/db/review-fingerprint-sql";
import { portfolios, trades } from "@/db/schema";
import { isRestorable } from "@/db/trade-bin";
import { positionRow } from "@/db/trade-filter";
import { isDivisionByZero } from "@/db/unique-violation";
import {
	type CurrencyUse,
	canBeIn,
	currencyProblem,
} from "@/lib/account-currency";
import { AccountEntryKind } from "@/lib/account-entry";
import { Broker } from "@/lib/broker";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { FILE_SOURCE_PREFIX } from "@/lib/import-record";
import { ExecutionKind } from "@/lib/position";
import { DailyLossUnit } from "@/lib/risk-rules";
import { BreakevenUnit } from "@/lib/trade-outcome";
import { ConversionSource, SpecSource } from "@/lib/trade-risk-schema";

type AccountRef = { userId: string; portfolioId: number };
type CurrencyChange = AccountRef & {
	from: string;
	to: string;
	/** Symbols whose results can be in `to`. JotTrade kept no currency with an old result. */
	openSymbols: string[];
};

const ConversionKey = {
	Risk: "conversionSource",
	Result: "exitConversionSource",
} as const;
type ConversionKey = (typeof ConversionKey)[keyof typeof ConversionKey];

/**
 * JotTrade knows that the amount is in another currency than `to`: it used a rate, or the
 * instrument has a known currency. With units that the trader confirmed, the currency
 * is only the trader's choice, so a wrong choice can be corrected.
 */
function isCalculatedElsewhere(snapshot: SQL, key: ConversionKey, to: string) {
	const path = sql.raw(`'${key}'`);
	const source = sql`${snapshot}->>${path}`;
	return sql`coalesce(${snapshot}->>'accountCurrency' <> ${to} AND (
	${source} IN (${ConversionSource.InstrumentPrice}, ${ConversionSource.UserProvided})
	OR (${source} = ${ConversionSource.Identity} AND ${snapshot}->>'specSource' = ${SpecSource.Registry})), false)`;
}

const ofAccount = ({ userId, portfolioId }: AccountRef) =>
	and(eq(trades.userId, userId), eq(trades.portfolioId, portfolioId));

const FILE_SOURCE_PATTERN = `${FILE_SOURCE_PREFIX}%`;

/**
 * A broker or a file reported the result of an imported trade, so JotTrade did not calculate it.
 * A file without a result is the exception: that trade has a snapshot of the calculation.
 */
function hasResultElsewhere({ to, openSymbols }: CurrencyChange) {
	const open = JSON.stringify(openSymbols);
	const isKnownSymbol = sql`${trades.symbol} NOT IN (SELECT jsonb_array_elements_text(${open}::jsonb))`;
	const isKnownResult = isCalculatedElsewhere(
		sql`${trades.pnlCalculationSnapshot}`,
		ConversionKey.Result,
		to,
	);
	return sql`(((${trades.importHash} IS NOT NULL OR ${trades.brokerSource} LIKE ${FILE_SOURCE_PATTERN}) AND ${trades.pnlCalculationSnapshot} IS NOT NULL AND ${isKnownResult}) OR (${trades.importHash} IS NULL AND ${trades.brokerSource} IS NULL AND CASE
	WHEN ${trades.executionCount} > 0 THEN EXISTS (SELECT 1 FROM trade_executions e WHERE e.trade_id = ${trades.id} AND e.kind = ${ExecutionKind.Exit} AND e.source_trade_id IS NULL AND (e.exit_quote_to_account_rate IS NOT NULL OR ${isKnownSymbol}))
	WHEN ${trades.pnlCalculationSnapshot} IS NOT NULL THEN ${isKnownResult}
	ELSE ${trades.netPnl} IS NOT NULL AND (${trades.exitQuoteToAccountRate} IS NOT NULL OR ${isKnownSymbol}) END))`;
}

/** One row with the `CurrencyUse` of the account. */
function currencyUseSql(change: CurrencyChange) {
	const { userId, portfolioId, to } = change;
	const entries = (isDeposit: SQL) =>
		sql`(SELECT count(*)::int FROM cash_flows f WHERE f.portfolio_id = p.id AND ${isDeposit})`;
	const isKnownRisk = isCalculatedElsewhere(
		sql`${trades.initialRiskSnapshot}`,
		ConversionKey.Risk,
		to,
	);
	const hasRiskElsewhere = sql`(${trades.initialRiskAmount} IS NOT NULL AND ${isKnownRisk})`;
	// The broker says which currency a synced account has. A risk in another one keeps its own currency.
	return sql`SELECT coalesce(p.currency, ${DEFAULT_CURRENCY}) AS currency,
	(SELECT count(*)::int FROM trades WHERE ${ofAccount(change)} AND ${positionRow}) AS trades,
	(SELECT count(*)::int FROM trades WHERE ${ofAccount(change)} AND ${isRestorable}) AS "deletedTrades",
	${entries(sql`f.kind = ${AccountEntryKind.Deposit}`)} AS deposits,
	${entries(sql`f.kind <> ${AccountEntryKind.Deposit}`)} AS "otherEntries",
	(p.starting_balance IS NOT NULL OR p.overall_loss_limit IS NOT NULL OR p.profit_target IS NOT NULL OR p.overall_limit_stop_balance IS NOT NULL) AS "hasLimits",
	(p.breakeven_within IS NOT NULL AND p.breakeven_unit = ${BreakevenUnit.Amount}) AS "hasBreakevenAmount",
	EXISTS (SELECT 1 FROM risk_rule_versions r WHERE r.portfolio_id = p.id AND (r.rules->'maxTradeRiskAmount' IS NOT NULL OR r.rules->'dailyLoss'->>'unit' = ${DailyLossUnit.Amount})) AS "hasRuleAmounts",
	b.broker,
	coalesce(b.account->>'currency', CASE WHEN b.broker = ${Broker.Binance} THEN ${DEFAULT_CURRENCY} END) AS "brokerCurrency",
	(SELECT count(*)::int FROM trades WHERE ${ofAccount(change)} AND ${trades.groupedIntoId} IS NULL AND (${hasResultElsewhere(change)} OR (b.id IS NULL AND ${hasRiskElsewhere}))) AS "calculatedTrades"
	FROM portfolios p LEFT JOIN broker_connections b ON b.portfolio_id = p.id
	WHERE p.id = ${portfolioId} AND p.user_id = ${userId}`;
}

async function readChange(
	{ userId, portfolioId }: AccountRef,
	from: string,
	to: string,
): Promise<CurrencyChange> {
	// With the bin: a restore must find each amount in the currency of the account.
	const symbols = await db
		.selectDistinct({ symbol: trades.symbol })
		.from(trades)
		.where(
			and(isNull(trades.groupedIntoId), ofAccount({ userId, portfolioId })),
		);
	return {
		userId,
		portfolioId,
		from,
		to,
		openSymbols: symbols
			.map(({ symbol }) => symbol)
			.filter((symbol) => canBeIn(symbol, from, to)),
	};
}

async function readUse(change: CurrencyChange) {
	const { rows } = await db.execute<CurrencyUse>(currencyUseSql(change));
	if (!rows[0]) throw new Error("Account not found.");
	return rows[0];
}

/** `to` is the currency that the trader considers. Without it, no trade is in another currency. */
export async function loadCurrencyUse(account: AccountRef, to?: string) {
	const { userId, portfolioId } = account;
	const { currency } = await requireOwnedPortfolio(userId, portfolioId);
	const from = currency ?? DEFAULT_CURRENCY;
	const use = await readUse(await readChange(account, from, to ?? from));
	return to ? use : { ...use, calculatedTrades: 0 };
}

/** Division by zero rolls back the batch. The rules are the same as in `currencyProblem`. */
function assertAllowedSql(change: CurrencyChange, isRename: boolean) {
	const isEmpty = sql`(u.trades + u."deletedTrades" + u.deposits + u."otherEntries" = 0 AND NOT u."hasLimits" AND NOT u."hasBreakevenAmount" AND NOT u."hasRuleAmounts")`;
	return sql`SELECT 1/(CASE WHEN u.broker IS NULL THEN ${isEmpty} OR ${isRename} ELSE u."brokerCurrency" IS NOT DISTINCT FROM ${change.to} END AND u."calculatedTrades" = 0)::int FROM (${currencyUseSql(change)}) u`;
}

/** The same snapshot with the new name of the currency. An amount that is known to be in another currency keeps its name. */
const renamed = (snapshot: SQL, key: ConversionKey, to: string) =>
	sql`CASE WHEN ${snapshot}->>'accountCurrency' <> ${to} AND NOT ${isCalculatedElsewhere(snapshot, key, to)}
	THEN ${snapshot} || jsonb_build_object('accountCurrency', ${to}::text) || CASE WHEN ${snapshot}->>'specSource' = ${SpecSource.ConfirmedUnits} AND ${snapshot}->>'quoteCurrency' = ${snapshot}->>'accountCurrency' THEN jsonb_build_object('quoteCurrency', ${to}::text) ELSE '{}'::jsonb END
	ELSE ${snapshot} END`;

/**
 * Renames the currency in the saved plans and results. The fingerprint of a trade holds this
 * currency, so the reviews get the new one too. If not, each reviewed trade shows as changed.
 */
function renameTradesSql(change: CurrencyChange) {
	const { to } = change;
	const columns = Object.values(getTableColumns(trades)).map((column) => {
		const value = sql`${column}`;
		if (column === trades.initialRiskSnapshot)
			return sql`${renamed(value, ConversionKey.Risk, to)} AS ${sql.identifier(column.name)}`;
		if (column === trades.pnlCalculationSnapshot)
			return sql`${renamed(value, ConversionKey.Result, to)} AS ${sql.identifier(column.name)}`;
		return value;
	});
	const frozenRisk = renamed(
		sql`(l.snapshot->'executionFacts'->'risk')`,
		ConversionKey.Risk,
		to,
	);
	const frozenResult = renamed(
		sql`(l.snapshot->'executionFacts'->'pnlContext')`,
		ConversionKey.Result,
		to,
	);
	return sql`WITH before AS MATERIALIZED (SELECT ${trades.id} AS id, ${executionFingerprintSql} AS print FROM trades WHERE ${ofAccount(change)}),
	after AS MATERIALIZED (SELECT ${trades.id} AS id, ${trades.initialRiskSnapshot} AS risk, ${trades.pnlCalculationSnapshot} AS result, ${executionFingerprintSql} AS print
		FROM (SELECT ${sql.join(columns, sql`, `)} FROM trades WHERE ${ofAccount(change)}) AS trades),
	changed AS MATERIALIZED (SELECT after.*, before.print AS old_print FROM after JOIN before USING (id) WHERE after.print <> before.print),
	links AS (UPDATE review_source_trades l SET execution_fingerprint = c.print,
		snapshot = l.snapshot || jsonb_build_object('executionFingerprint', c.print, 'executionFacts', l.snapshot->'executionFacts' || jsonb_build_object(
			'risk', ${frozenRisk},
			'pnlContext', ${frozenResult}))
		FROM changed c WHERE l.trade_id = c.id AND l.execution_fingerprint = c.old_print)
	UPDATE trades t SET initial_risk_snapshot = c.risk, pnl_calculation_snapshot = c.result,
		reviewed_execution_fingerprint = CASE WHEN t.reviewed_execution_fingerprint = c.old_print THEN c.print ELSE t.reviewed_execution_fingerprint END,
		reviewed_edit_revision=NULL
	FROM changed c WHERE t.id = c.id`;
}

type AccountPatch = Partial<
	Omit<PgUpdateSetSource<typeof portfolios>, "id" | "userId" | "currency">
>;
export type CurrencyRequest = { to: string; isRename: boolean };

const CHANGED =
	"This account changed while you worked, so nothing was saved. Try again.";

/**
 * Saves the account. The currency changes only while the account holds no amount, or as a
 * rename that the trader confirmed. The locked account stops a new trade, entry, rule or
 * connection until the change is complete.
 */
export async function saveAccount(
	account: AccountRef,
	patch: AccountPatch,
	request?: CurrencyRequest,
) {
	const { userId, portfolioId } = account;
	const isOwned = and(
		eq(portfolios.id, portfolioId),
		eq(portfolios.userId, userId),
	);
	if (!request) {
		const [updated] = await db
			.update(portfolios)
			.set(patch)
			.where(isOwned)
			.returning();
		if (!updated) throw new Error("Account not found.");
		return updated;
	}
	const { to, isRename } = request;
	const { currency } = await requireOwnedPortfolio(userId, portfolioId);
	const from = currency ?? DEFAULT_CURRENCY;
	const update = db
		.update(portfolios)
		.set({ ...patch, currency: to })
		.where(isOwned)
		.returning();
	if (from === to)
		return inCurrency(account, from, async () => {
			const [, [updated]] = await db.batch([
				lockPortfolioInCurrency(userId, portfolioId, from),
				update,
			]);
			return updated;
		});

	const change = await readChange(account, from, to);
	const requireAllowed = async () => {
		const problem = currencyProblem(await readUse(change), to, isRename);
		if (problem) throw new Error(problem);
	};
	await requireAllowed();
	try {
		const results = await db.batch([
			lockPortfolioInCurrency(userId, portfolioId, from),
			db.execute(assertAllowedSql(change, isRename)),
			db.execute(renameTradesSql(change)),
			db.execute(
				sql`UPDATE review_periods SET currency_snapshot = ${to} WHERE currency_snapshot <> ${to} AND portfolio_id = ${portfolioId} AND user_id = ${userId}`,
			),
			update,
		]);
		return results[4][0];
	} catch (error) {
		await requireAllowed();
		if (isDivisionByZero(error)) throw new Error(CHANGED);
		throw error;
	}
}
