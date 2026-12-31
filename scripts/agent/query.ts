import { Client } from "pg";
import type { Instance } from "./instance";

/** Runs one query that cannot write: a proof must change data through the app. */
export async function query(instance: Instance, sql: string) {
	const client = new Client({
		connectionString: instance.databaseUrl,
		options: "-c default_transaction_read_only=on -c statement_timeout=10000",
	});
	await client.connect();
	try {
		// The extended protocol takes one statement, so no second one can turn writes on.
		const statement = { text: sql, queryMode: "extended" };
		return (await client.query(statement)).rows;
	} finally {
		await client.end();
	}
}
