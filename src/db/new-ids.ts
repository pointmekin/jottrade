import { sql } from "drizzle-orm";
import { db } from "@/db";

type IdTable =
	| "portfolios"
	| "strategies"
	| "trades"
	| "review_periods"
	| "trade_templates";

/** Ids from the sequence. One statement of a batch cannot read the ids that another one made. */
export async function newIds(table: IdTable, count: number) {
	const { rows } = await db.execute<{ id: number }>(
		sql`SELECT nextval(pg_get_serial_sequence(${table}, 'id'))::int AS id FROM generate_series(1, ${count}::int)`,
	);
	return rows.map(({ id }) => id);
}
