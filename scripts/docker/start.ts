// The first process of the container: check the settings, migrate the database,
// start the server, and sync the brokers once a day. The Dockerfile bundles it.
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { Client } from "pg";
import { applyMigrations } from "../db/database";
import { startDailyBrokerSync } from "./daily-broker-sync";
import { settingsProblems } from "./settings";

const SERVER_ENTRY = ".output/server/index.mjs";
const DEFAULT_PORT = "3000";

/** A refused connection to a name with two addresses has its text only in the parts. */
function reasonOf(error: unknown): string {
	if (error instanceof AggregateError) return reasonOf(error.errors[0]);
	if (!(error instanceof Error)) return String(error);
	return error.cause ? reasonOf(error.cause) : error.message;
}

async function migrateDatabase(connectionString: string) {
	const client = new Client({ connectionString });
	try {
		await client.connect();
	} catch (error) {
		throw new Error(`no connection to the database: ${reasonOf(error)}`);
	}
	try {
		await applyMigrations(client);
	} catch (error) {
		throw new Error(
			`a database migration failed: ${reasonOf(error)}\nYour data is as before: the server took back the changes of this migration run. Start the version that you had before.`,
		);
	} finally {
		await client.end();
	}
}

async function main() {
	const problems = settingsProblems(process.env);
	if (problems.length > 0) throw new Error(problems.join("\n"));
	await migrateDatabase(process.env.DATABASE_URL ?? "");
	console.log("The database is up to date.");

	process.env.PORT ||= DEFAULT_PORT;
	process.env.CRON_SECRET ||= randomBytes(32).toString("hex");
	await import(pathToFileURL(SERVER_ENTRY).href);
	startDailyBrokerSync(
		`http://127.0.0.1:${process.env.PORT}`,
		process.env.CRON_SECRET,
	);
}

main().catch((error) => {
	console.error(`JotTrade did not start: ${reasonOf(error)}`);
	process.exit(1);
});
