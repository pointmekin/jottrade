import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import { db } from "@/db";
import { lockPortfolios } from "@/db/portfolios";
import { tags, trades } from "@/db/schema";
import { activeStrategySql, requireOwnedStrategy } from "@/db/strategies";
import { liveTrade } from "@/db/trade-filter";
import { currentExecutionFingerprint } from "@/lib/review-execution-fingerprint";
import {
	type BulkEditInput,
	type BulkEditResult,
	BulkTradeAction,
	type BulkTradeChange,
} from "@/lib/trade-tag";

export const BULK_EDIT_STALE_MESSAGE =
	"Some selected trades changed or were removed while you worked. Nothing was changed. Reload and try again.";

const idSet = (ids: number[]) =>
	sql`(SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`;

type Scope = { userId: string; portfolioIds: number[]; tradeIds: number[] };

const inOwnedAccounts = ({ userId, portfolioIds }: Scope) =>
	and(
		liveTrade,
		eq(trades.userId, userId),
		inArray(trades.portfolioId, portfolioIds),
	);

function requireEveryTrade({ portfolioIds, tradeIds }: Scope, found: number) {
	const missing = tradeIds.length - found;
	if (missing > 0)
		throw new Error(
			`${missing} of ${tradeIds.length} selected trades were deleted or are not in ${portfolioIds.length === 1 ? "this account" : "these accounts"}. Nothing was changed. Clear the selection and select the trades again.`,
		);
}

async function requireOwnedTrades(scope: Scope) {
	const rows = await db
		.select({ id: trades.id })
		.from(trades)
		.where(and(inOwnedAccounts(scope), inArray(trades.id, scope.tradeIds)));
	requireEveryTrade(scope, rows.length);
}

/** Whole rows, because the fingerprint reads most of a trade and takes a missing field as null. */
async function loadOwnedTrades(scope: Scope) {
	const rows = await db
		.select()
		.from(trades)
		.where(and(inOwnedAccounts(scope), inArray(trades.id, scope.tradeIds)));
	requireEveryTrade(scope, rows.length);
	return rows;
}

async function requireOwnedTags(userId: string, tagIds: number[]) {
	const rows = await db
		.select({ id: tags.id })
		.from(tags)
		.where(and(eq(tags.userId, userId), inArray(tags.id, tagIds)));
	if (rows.length !== tagIds.length)
		throw new Error("A chosen tag no longer exists. Nothing was changed.");
}

/**
 * Locks the selected trades and checks, inside the same statement, that the
 * user still owns every one. When a check fails, the statement changes nothing.
 */
function guardedSql(scope: Scope, extraGuard: SQL, change: SQL) {
	const { userId, portfolioIds, tradeIds } = scope;
	return sql`WITH owned AS MATERIALIZED (SELECT id, edit_revision FROM trades WHERE user_id=${userId} AND portfolio_id IN ${idSet(portfolioIds)} AND id IN ${idSet(tradeIds)} AND deleted_at IS NULL ORDER BY id FOR UPDATE),
 allowed AS MATERIALIZED (SELECT (SELECT count(*) FROM owned)=${tradeIds.length} AND ${extraGuard} AS ok),
 ${change}
 SELECT (SELECT ok FROM allowed) AS ok, (SELECT count(*)::int FROM changed) AS changed`;
}

function ownedTagsGuard(userId: string, tagIds: number[]) {
	return sql`(SELECT count(*) FROM tags WHERE user_id=${userId} AND id IN ${idSet(tagIds)})=${tagIds.length}`;
}

const bumpRevision = (source: string) =>
	sql.raw(
		`changed AS (UPDATE trades SET edit_revision=edit_revision+1 WHERE id IN (SELECT DISTINCT trade_id FROM ${source}) RETURNING id)`,
	);

type RowChange = Exclude<
	BulkTradeChange,
	{ action: typeof BulkTradeAction.MarkReviewed }
>;

async function changeSql(scope: Scope, change: RowChange) {
	const { userId } = scope;
	await requireOwnedTrades(scope);
	if (
		change.action === BulkTradeAction.AddTags ||
		change.action === BulkTradeAction.RemoveTags
	)
		await requireOwnedTags(userId, change.tagIds);
	if (change.action === BulkTradeAction.SetStrategy)
		await requireOwnedStrategy(userId, change.setupId);
	switch (change.action) {
		case BulkTradeAction.AddTags:
			return guardedSql(
				scope,
				ownedTagsGuard(userId, change.tagIds),
				sql`linked AS (INSERT INTO trade_tags(trade_id, tag_id) SELECT o.id, t.id FROM owned o CROSS JOIN tags t WHERE t.user_id=${userId} AND t.id IN ${idSet(change.tagIds)} AND (SELECT ok FROM allowed) ON CONFLICT DO NOTHING RETURNING trade_id),
 ${bumpRevision("linked")}`,
			);
		case BulkTradeAction.RemoveTags:
			return guardedSql(
				scope,
				ownedTagsGuard(userId, change.tagIds),
				sql`unlinked AS (DELETE FROM trade_tags WHERE trade_id IN (SELECT id FROM owned) AND tag_id IN ${idSet(change.tagIds)} AND (SELECT ok FROM allowed) RETURNING trade_id),
 ${bumpRevision("unlinked")}`,
			);
		case BulkTradeAction.SetStrategy:
			return guardedSql(
				scope,
				change.setupId === null
					? sql`true`
					: activeStrategySql(userId, change.setupId),
				sql`changed AS (UPDATE trades SET setup_id=${change.setupId}, edit_revision=edit_revision+1 WHERE id IN (SELECT id FROM owned) AND (SELECT ok FROM allowed) AND setup_id IS DISTINCT FROM ${change.setupId}::int RETURNING id)`,
			);
		case BulkTradeAction.SetConfidence:
			return guardedSql(
				scope,
				sql`true`,
				sql`changed AS (UPDATE trades SET confidence=${change.confidence}, edit_revision=edit_revision+1 WHERE id IN (SELECT id FROM owned) AND (SELECT ok FROM allowed) AND confidence IS DISTINCT FROM ${change.confidence}::text RETURNING id)`,
			);
	}
}

/** The fingerprint is computed from the loaded row, so the update applies only while each row still has that edit revision. */
async function markReviewedSql(scope: Scope, now: Date) {
	const rows = await loadOwnedTrades(scope);
	const expected = await Promise.all(
		rows.map(async (row) => ({
			id: row.id,
			revision: row.editRevision,
			fingerprint: await currentExecutionFingerprint(row),
		})),
	);
	return guardedSql(
		scope,
		sql`(SELECT count(*) FROM owned o JOIN jsonb_to_recordset(${JSON.stringify(expected)}::jsonb) AS v(id int, revision int, fingerprint text) ON v.id=o.id AND v.revision=o.edit_revision)=${expected.length}`,
		sql`changed AS (UPDATE trades t SET reviewed_at=${now}, reviewed_execution_fingerprint=v.fingerprint, reviewed_edit_revision=t.edit_revision+1, annotation_revision=t.annotation_revision+1, edit_revision=t.edit_revision+1 FROM jsonb_to_recordset(${JSON.stringify(expected)}::jsonb) AS v(id int, revision int, fingerprint text) WHERE t.id=v.id AND t.id IN (SELECT id FROM owned) AND (SELECT ok FROM allowed) AND t.edit_revision=v.revision AND NOT (t.reviewed_at IS NOT NULL AND t.reviewed_execution_fingerprint IS NOT DISTINCT FROM v.fingerprint) RETURNING t.id)`,
	);
}

type BulkEdit = Omit<BulkEditInput, "portfolioId"> & {
	portfolioIds: number[];
};

export async function bulkEditTrades(
	userId: string,
	input: BulkEdit,
	now = new Date(),
): Promise<BulkEditResult> {
	const scope = { userId, ...input };
	const { change } = input;
	const statement =
		change.action === BulkTradeAction.MarkReviewed
			? await markReviewedSql(scope, now)
			: await changeSql(scope, change);
	// The account lock is its own statement, so the guarded statement takes its
	// snapshot after it waits; deleteStrategy takes the same lock first.
	const [, result] = await db.batch([
		lockPortfolios(userId, input.portfolioIds),
		db.execute<{ ok: boolean; changed: number }>(statement),
	]);
	const [outcome] = result.rows;
	if (!outcome?.ok) throw new Error(BULK_EDIT_STALE_MESSAGE);
	return { selected: input.tradeIds.length, changed: Number(outcome.changed) };
}
