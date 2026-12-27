import { sql } from "drizzle-orm";
import { db } from "@/db";

// Keep this below the 5 s that the health check in the Dockerfile waits.
const TIMEOUT_MS = 3_000;

/** False when the database refuses the query, or does not answer in time. */
export async function isDatabaseUp(): Promise<boolean> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<false>((resolve) => {
		timer = setTimeout(() => resolve(false), TIMEOUT_MS);
	});
	const query = db.execute(sql`select 1`).then(
		() => true,
		(error) => {
			// One line, because Docker asks again and again.
			console.error(`Health check failed: ${error.cause?.message ?? error}`);
			return false;
		},
	);
	try {
		return await Promise.race([query, timeout]);
	} finally {
		clearTimeout(timer);
	}
}
