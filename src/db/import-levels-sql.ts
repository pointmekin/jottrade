import { type SQL, sql } from "drizzle-orm";
import type { importedLevels } from "@/lib/import-levels";

/**
 * Only empty prices change, so a stop or a target that the trader wrote stays.
 * The import undo compares `edit_revision`, so this write cannot raise it.
 */
const fillLevels = (
	userId: string,
	portfolioId: number,
	batchId: string,
	levels: SQL,
) => sql`UPDATE trades t SET management_stop_price=COALESCE(t.management_stop_price,l.stop),target_price=COALESCE(t.target_price,l.target),reviewed_edit_revision=NULL
 FROM (${levels}) l WHERE t.id=l.trade_id AND t.user_id=${userId} AND t.portfolio_id=${portfolioId} AND t.deleted_at IS NULL
 AND EXISTS(SELECT 1 FROM import_batches WHERE id=${batchId} AND user_id=${userId} AND state='applied')
 AND ((t.management_stop_price IS NULL AND l.stop IS NOT NULL) OR (t.target_price IS NULL AND l.target IS NOT NULL))`;

export const importLevelsSql = (
	userId: string,
	portfolioId: number,
	batchId: string,
	levels: ReturnType<typeof importedLevels>,
) =>
	fillLevels(
		userId,
		portfolioId,
		batchId,
		sql`SELECT DISTINCT ON (i.trade_id) i.trade_id,x.stop,x.target FROM jsonb_to_recordset(${JSON.stringify(levels)}::jsonb) AS x(fingerprint text,occurrence int,stop numeric,target numeric)
 JOIN import_identities i ON i.user_id=${userId} AND i.portfolio_id=${portfolioId} AND i.kind='trades' AND i.state='active' AND i.fingerprint=x.fingerprint AND i.occurrence=x.occurrence`,
	);

/** A grouped position has the prices that all its rows agree on. */
export const groupedLevelsSql = (
	userId: string,
	portfolioId: number,
	batchId: string,
) =>
	fillLevels(
		userId,
		portfolioId,
		batchId,
		sql`SELECT grouped_into_id AS trade_id,CASE WHEN COUNT(DISTINCT management_stop_price)=1 AND COUNT(management_stop_price)=COUNT(*) THEN MAX(management_stop_price) END AS stop,CASE WHEN COUNT(DISTINCT target_price)=1 AND COUNT(target_price)=COUNT(*) THEN MAX(target_price) END AS target
 FROM trades WHERE user_id=${userId} AND portfolio_id=${portfolioId} AND grouped_into_id IS NOT NULL AND deleted_at IS NULL GROUP BY grouped_into_id`,
	);
