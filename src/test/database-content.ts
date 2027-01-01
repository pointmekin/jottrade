import { sql } from "drizzle-orm";

/** One row for each table, with a hash of all its content. */
export async function contentOfDatabase(db: typeof import("@/db").db) {
	const { rows: tables } = await db.execute<{ name: string }>(
		sql`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`,
	);
	const content: Record<string, unknown> = {};
	for (const { name } of tables) {
		const { rows } = await db.execute(
			sql`SELECT count(*)::int AS count, md5(string_agg(t::text, ',' ORDER BY t::text)) AS hash FROM ${sql.identifier(name)} t`,
		);
		content[name] = rows[0];
	}
	return content;
}
