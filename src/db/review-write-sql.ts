import { type SQL, sql } from "drizzle-orm";
import { reviewClock } from "@/lib/review";
import { closedInReview } from "@/lib/review-trades";
import { TradeStatus } from "@/lib/trade";
import { executionFingerprintSql } from "./review-fingerprint-sql";
import type { readReview } from "./reviews";
import { zonedDay } from "./trading-day-sql";

type LoadedReview = Awaited<ReturnType<typeof readReview>>;
export function reviewSignatureCheck(
	userId: string,
	portfolioId: number,
	review: LoadedReview,
) {
	const { window, sources } = review;
	const clock = reviewClock(window);
	const tradeDay = zonedDay(
		sql`(case when trades.status = ${TradeStatus.Closed} then coalesce(trades.exit_date,trades.entry_date) else trades.entry_date end)`,
		clock,
	);
	const fillDay = zonedDay(sql`trade_executions.executed_at`, clock);
	const flowDay = zonedDay(sql`cash_flows.occurred_at`, clock);
	const inWindow = (day: SQL) =>
		sql`${day} >= ${window.periodStart} and ${day} < ${window.periodEndExclusive}`;
	const tradeInWindow = sql`case when trades.execution_count > 0 then exists(select 1 from trade_executions where trade_executions.trade_id = trades.id and trade_executions.user_id = ${userId} and ${inWindow(fillDay)}) else ${inWindow(tradeDay)} end`;
	return sql`coalesce((select jsonb_agg(jsonb_build_array(id,md5(to_jsonb(trades)::text)) order by id) from trades where user_id = ${userId} and portfolio_id = ${portfolioId} and grouped_into_id is null and deleted_at is null and ${tradeInWindow}),'[]'::jsonb) = ${JSON.stringify(sources.tradeSignatures)}::jsonb
 and coalesce((select jsonb_agg(jsonb_build_array(id,md5(to_jsonb(cash_flows)::text)) order by id) from cash_flows where user_id = ${userId} and portfolio_id = ${portfolioId} and ${inWindow(flowDay)}),'[]'::jsonb) = ${JSON.stringify(sources.flowSignatures)}::jsonb`;
}
export function reviewSourceWrites(review: LoadedReview, complete: boolean) {
	const tradeRecords = review.sources.trades.map((snapshot) => ({
		id: snapshot.id,
		fingerprint: snapshot.executionFingerprint,
		snapshot,
	}));
	const flowRecords = review.sources.flows.map((snapshot) => ({
		id: snapshot.id,
		fingerprint: snapshot.executionFingerprint,
		snapshot,
	}));
	return sql`trade_links as (
 insert into review_source_trades(review_id,trade_id,execution_fingerprint,snapshot,included_in_snapshot)
 select saved.id, source.id, source.fingerprint, source.snapshot, ${complete} from saved cross join jsonb_to_recordset(${JSON.stringify(tradeRecords)}::jsonb) as source(id integer,fingerprint text,snapshot jsonb)
 on conflict(review_id,trade_id) do update set execution_fingerprint = case when ${complete} then excluded.execution_fingerprint else review_source_trades.execution_fingerprint end, snapshot = case when ${complete} then excluded.snapshot else review_source_trades.snapshot end, included_in_snapshot = case when ${complete} then true else review_source_trades.included_in_snapshot end returning trade_id
 ), flow_links as (
 insert into review_source_cash_flows(review_id,cash_flow_id,execution_fingerprint,snapshot,included_in_snapshot)
 select saved.id, source.id, source.fingerprint, source.snapshot, ${complete} from saved cross join jsonb_to_recordset(${JSON.stringify(flowRecords)}::jsonb) as source(id integer,fingerprint text,snapshot jsonb)
 on conflict(review_id,cash_flow_id) do update set execution_fingerprint = case when ${complete} then excluded.execution_fingerprint else review_source_cash_flows.execution_fingerprint end, snapshot = case when ${complete} then excluded.snapshot else review_source_cash_flows.snapshot end, included_in_snapshot = case when ${complete} then true else review_source_cash_flows.included_in_snapshot end returning cash_flow_id
 ), excluded_trades as (
 update review_source_trades set included_in_snapshot = false where ${complete} and review_id in(select id from saved) and trade_id not in(select id from jsonb_to_recordset(${JSON.stringify(tradeRecords)}::jsonb) as source(id integer)) returning trade_id
 ), excluded_flows as (
 update review_source_cash_flows set included_in_snapshot = false where ${complete} and review_id in(select id from saved) and cash_flow_id not in(select id from jsonb_to_recordset(${JSON.stringify(flowRecords)}::jsonb) as source(id integer)) returning cash_flow_id
 )`;
}

/** A finished day also reviews its closed trades. A trade that is reviewed and did not change stays as it is. */
export function reviewedTradesWrite(
	userId: string,
	portfolioId: number,
	{ sources }: LoadedReview,
	isMarking: boolean,
) {
	const ids = sources.trades.filter(closedInReview).map(({ id }) => id);
	return sql`reviewed_trades as (
 update trades set reviewed_at=now(),reviewed_execution_fingerprint=${executionFingerprintSql},reviewed_edit_revision=edit_revision+1,annotation_revision=annotation_revision+1,edit_revision=edit_revision+1 where ${isMarking} and exists(select 1 from saved) and user_id=${userId} and portfolio_id=${portfolioId} and status=${TradeStatus.Closed} and deleted_at is null and id in(select value::int from jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)) and (reviewed_at is null or reviewed_execution_fingerprint is distinct from ${executionFingerprintSql}) returning id
 )`;
}
