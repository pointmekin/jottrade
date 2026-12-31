import { sql } from "drizzle-orm";
import { ImportAction } from "@/lib/import-batch";
import { ExecutionKind } from "@/lib/position";

/** The result of the exits in a snapshot of a trade. */
export const exitsNetSql = (snapshot: string) =>
	sql.raw(
		`COALESCE((SELECT SUM((fill->>'realizedPnl')::numeric) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(${snapshot}->'fills')='array' THEN ${snapshot}->'fills' ELSE '[]'::jsonb END) fill WHERE fill->>'kind'='${ExecutionKind.Exit}'),0)`,
	);

const WRITTEN = [ImportAction.Insert, ImportAction.Reimport]
	.map((action) => `'${action}'`)
	.join(",");
const CORRECTED = `'${ImportAction.Correct}'`;

/** Replaces the fills of the trades in `changed`, which gives the trade and its new fills. */
function replaceFills(
	userId: string,
	portfolioId: number,
	changed: ReturnType<typeof sql>,
) {
	return sql`WITH changed AS MATERIALIZED (${changed}),
 removed AS (DELETE FROM trade_executions e USING changed c WHERE e.trade_id=c.id AND e.user_id=${userId} RETURNING e.id),
 added AS (INSERT INTO trade_executions (user_id,portfolio_id,trade_id,kind,executed_at,price,quantity,fees,exit_quote_to_account_rate,realized_pnl,source_trade_id,sequence)
 SELECT ${userId},${portfolioId},c.id,f->>'kind',(f->>'executedAt')::timestamp,(f->>'price')::numeric,(f->>'quantity')::numeric,(f->>'fees')::numeric,(f->>'exitQuoteToAccountRate')::numeric,(f->>'realizedPnl')::numeric,(f->>'sourceTradeId')::int,n
 FROM changed c CROSS JOIN LATERAL jsonb_array_elements(c.fills) WITH ORDINALITY AS item(f,n) RETURNING id)
 UPDATE trades t SET execution_count=jsonb_array_length(c.fills),reviewed_edit_revision=NULL FROM changed c WHERE t.id=c.id AND t.user_id=${userId} AND t.deleted_at IS NULL RETURNING t.id`;
}

/**
 * Runs after the commit of a batch, in the same transaction. The revision of a trade is the one
 * that the commit wrote, so a second run changes nothing.
 */
export function importFillsSql(
	userId: string,
	portfolioId: number,
	batchId: string,
) {
	return replaceFills(
		userId,
		portfolioId,
		sql`SELECT t.id,p->'after'->'fills' AS fills FROM import_batches b CROSS JOIN LATERAL jsonb_array_elements(b.outcomes) p
 JOIN trades t ON t.id=(p->>'recordId')::int AND t.user_id=${userId} AND t.portfolio_id=${portfolioId} AND t.deleted_at IS NULL AND t.edit_revision=(p->>'afterRevision')::int
 WHERE b.id=${batchId} AND b.user_id=${userId} AND b.portfolio_id=${portfolioId} AND b.state='applied' AND p->'after'->>'kind'='trades' AND p->>'action' IN (${sql.raw(`${WRITTEN},${CORRECTED}`)})
 AND jsonb_typeof(p->'after'->'fills')='array' AND (jsonb_array_length(p->'after'->'fills')>0 OR t.execution_count>0)`,
	);
}

/** Runs after the undo of a batch. The undo raised the revision of each trade that it restored. */
export function undoFillsSql(
	userId: string,
	portfolioId: number,
	batchId: string,
) {
	return replaceFills(
		userId,
		portfolioId,
		sql`SELECT t.id,COALESCE(p->'before'->'fills','[]'::jsonb) AS fills FROM import_batches b CROSS JOIN LATERAL jsonb_array_elements(b.outcomes) p
 JOIN trades t ON t.id=(p->>'recordId')::int AND t.user_id=${userId} AND t.portfolio_id=${portfolioId} AND t.deleted_at IS NULL AND t.edit_revision=(p->>'afterRevision')::int+1
 WHERE b.id=${batchId} AND b.user_id=${userId} AND b.portfolio_id=${portfolioId} AND p->>'undoState'='undone' AND p->>'action'=${ImportAction.Correct}
 AND jsonb_typeof(p->'after'->'fills')='array'`,
	);
}
