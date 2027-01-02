import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { localUrl } from "../db/local";
import { sampleBinance, startFakeBinance } from "./fake-binance";
import { sampleAccount, startFakeExness } from "./fake-exness";
import { startFakeResend } from "./fake-resend";

const USAGE = `Usage: npm run verify -- [--no-build] [playwright test arguments]

Creates a disposable jottrade_test_* database on the local PostgreSQL server,
seeds it, builds the app, checks the client bundle, runs the database
isolation tests and the Playwright suite against the production build, then
drops the database.

  --no-build   Reuse the existing .output/ build.`;

const SERVER_ENTRY = ".output/server/index.mjs";
const DATABASE_TESTS = [
	"src/test/user-isolation.integration.test.ts",
	"src/test/saved-symbols.integration.test.ts",
	"src/test/trading-sessions.integration.test.ts",
	"src/test/chart-preferences.integration.test.ts",
	"src/test/trade-templates.integration.test.ts",
	"src/test/all-accounts.integration.test.ts",
	"src/test/monthly-results.integration.test.ts",
	"src/test/sample-account.integration.test.ts",
	"src/test/sample-ai-tools.integration.test.ts",
	"src/test/trade-neighbours.integration.test.ts",
	"src/test/trade-list.integration.test.ts",
	"src/test/trade-reads.integration.test.ts",
	"src/test/strategy-isolation.integration.test.ts",
	"src/test/find-trades.integration.test.ts",
	"src/test/sign-up-provisioning.integration.test.ts",
	"src/test/sign-up-mode.integration.test.ts",
	"src/test/password-recovery.integration.test.ts",
	"src/test/two-factor.integration.test.ts",
	"src/test/session-revocation.integration.test.ts",
	"src/test/account-deletion.integration.test.ts",
	"src/test/ai-connection.integration.test.ts",
	"src/test/ai-answers.integration.test.ts",
	"src/test/ai-read-tools.integration.test.ts",
	"src/test/ai-trade-tool.integration.test.ts",
	"src/test/ai-check-trade.integration.test.ts",
	"src/test/trade-images.integration.test.ts",
	"src/test/trade-create-idempotency.integration.test.ts",
	"src/test/trade-close.integration.test.ts",
	"src/test/trade-bin.integration.test.ts",
	"src/test/trade-bin-totals.integration.test.ts",
	"src/test/trade-bin-removal.integration.test.ts",
	"src/test/trade-bin-imports.integration.test.ts",
	"src/test/risk-rules.integration.test.ts",
	"src/test/rule-compliance.integration.test.ts",
	"src/test/home.integration.test.ts",
	"src/test/today-rule-reads.integration.test.ts",
	"src/test/planned-trade.integration.test.ts",
	"src/test/prop-limits.integration.test.ts",
	"src/test/prop-entries.integration.test.ts",
	"src/test/challenge.integration.test.ts",
	"src/test/account-currency.integration.test.ts",
	"src/test/account-currency-race.integration.test.ts",
	"src/test/positions.integration.test.ts",
	"src/test/position-grouping.integration.test.ts",
	"src/test/import-answer.integration.test.ts",
	"src/test/statement-import.integration.test.ts",
	"src/test/csv-import.integration.test.ts",
	"src/test/import-undo-zero.integration.test.ts",
	"src/test/mt5-import.integration.test.ts",
	"src/test/ibkr-import.integration.test.ts",
	"src/test/daily-results.integration.test.ts",
	"src/test/trading-day-screens.integration.test.ts",
	"src/test/trading-day-change.integration.test.ts",
	"src/test/review-positions.integration.test.ts",
	"src/test/review-window.integration.test.ts",
	"src/test/tag-insights.integration.test.ts",
	"src/test/check-insights.integration.test.ts",
	"src/test/sizing-insights.integration.test.ts",
	"src/test/session-insights.integration.test.ts",
	"src/test/performance-reads.integration.test.ts",
	"src/test/habit-filter.integration.test.ts",
	"src/test/breakeven.integration.test.ts",
	"src/test/habit-order.integration.test.ts",
	"src/test/habit-reads.integration.test.ts",
	"src/test/losing-adds.integration.test.ts",
	"src/test/review-next-action.integration.test.ts",
	"src/test/review-promise.integration.test.ts",
	"src/test/review-queue.integration.test.ts",
	"src/test/catch-up.integration.test.ts",
	"src/test/account-balances.integration.test.ts",
	"src/test/balance-at-entry.integration.test.ts",
	"src/test/account-history.integration.test.ts",
	"src/test/account-archive.integration.test.ts",
	"src/test/account-archive-sync.integration.test.ts",
	"src/test/broker-sync.integration.test.ts",
	"src/test/binance-sync.integration.test.ts",
	"src/test/broker-match-loading.integration.test.ts",
	"src/test/broker-sync-race.integration.test.ts",
	"src/test/trade-candles.integration.test.ts",
	"src/test/file-trade-candles.integration.test.ts",
];
// Blank optional integrations, so a developer's .env never reaches the run.
const BLANK_KEYS = [
	"GOOGLE_CLIENT_ID",
	"GOOGLE_CLIENT_SECRET",
	"GCP_BUCKET_NAME",
	"GCP_SERVICE_ACCOUNT_KEY",
	"GEMINI_API_KEY",
	"RESEND_API_KEY",
	"EMAIL_FROM",
	"CRON_SECRET",
	"SIGN_UP_MODE",
];
// The build and the database tests run without them. Only the main server of the
// browser suite gets them, which also shows that the server reads them at run time.
// No storage: the deletion of an account would call the real one.
const INVENTED_SERVICES = {
	GOOGLE_CLIENT_ID: "sentinel-google-id",
	GOOGLE_CLIENT_SECRET: "sentinel-google-secret",
	GEMINI_API_KEY: "sentinel-gemini-key",
	RESEND_API_KEY: "sentinel-resend-key",
	EMAIL_FROM: "JotTrade <no-reply@jottrade.test>",
};

let interrupted = false;
let active: ChildProcess | undefined;
// Stop the running step, then let `finally` drop the database.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
	process.on(signal, () => {
		interrupted = true;
		active?.kill(signal);
	});
}

function anyFreePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer()
			.once("error", reject)
			.listen(0, "127.0.0.1", () => {
				const address = server.address();
				const port = typeof address === "object" && address ? address.port : 0;
				server.close(() => resolve(port));
			});
	});
}

function bin(name: string) {
	return join("node_modules", ".bin", name);
}

function exec(command: string, args: string[], env: NodeJS.ProcessEnv) {
	return new Promise<{ code: number | null; signal: string | null }>(
		(resolve, reject) => {
			const child = spawn(command, args, { stdio: "inherit", env });
			active = child;
			child.once("error", reject);
			child.once("close", (code, signal) => {
				active = undefined;
				resolve({ code, signal });
			});
		},
	);
}

async function run(
	label: string,
	command: string,
	args: string[],
	env: NodeJS.ProcessEnv,
) {
	if (interrupted) throw new Error("Interrupted.");
	console.log(`\n▶ ${label}`);
	const { code, signal } = await exec(command, args, env);
	if (interrupted || signal) throw new Error("Interrupted.");
	if (code !== 0) throw new Error(`${label} failed with exit code ${code}.`);
}

const tsx = (script: string, ...args: string[]): [string, string[]] => [
	process.execPath,
	["--import", "tsx", script, ...args],
];

async function main(argv: string[]) {
	if (argv.includes("--help")) return console.log(USAGE);
	const shouldBuild = !argv.includes("--no-build");
	const playwrightArgs = argv.filter((arg) => arg !== "--no-build");

	// Not a fixed port: the server starts minutes later, so two runs could both see it as free.
	const port = await anyFreePort();
	const bareUrl = `http://127.0.0.1:${await anyFreePort()}`;
	const closedUrl = `http://127.0.0.1:${await anyFreePort()}`;
	const baseUrl = `http://127.0.0.1:${port}`;
	const database = `jottrade_test_verify_${randomBytes(4).toString("hex")}`;
	const databaseUrl = localUrl(database);
	// The db CLI refuses NODE_ENV=production, and Vite picks its own mode.
	const inherited = { ...process.env };
	delete inherited.NODE_ENV;
	const exness = await startFakeExness(sampleAccount());
	const binance = await startFakeBinance(sampleBinance());
	const resend = await startFakeResend();
	const env: NodeJS.ProcessEnv = {
		...inherited,
		...Object.fromEntries(BLANK_KEYS.map((key) => [key, ""])),
		DATABASE_URL: databaseUrl,
		DATABASE_DRIVER: "pg",
		BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
		BETTER_AUTH_URL: baseUrl,
		EXNESS_API_URL: exness.url,
		BINANCE_API_URL: binance.url,
		RESEND_API_URL: resend.url,
		AI_CONNECTIONS: "on",
		PORT: String(port),
		VERIFY_BASE_URL: baseUrl,
		VERIFY_BARE_URL: bareUrl,
		VERIFY_CLOSED_URL: closedUrl,
		VERIFY_DATABASE_URL: databaseUrl,
	};

	console.log(`Database: ${database}. App: ${baseUrl}.`);
	try {
		await run(
			"Database: create, migrate, seed",
			...tsx("scripts/db/cli.ts", "reset"),
			env,
		);
		if (shouldBuild) {
			await run("Production build", bin("vite"), ["build"], env);
		} else if (!existsSync(SERVER_ENTRY)) {
			throw new Error(`--no-build needs an existing ${SERVER_ENTRY}.`);
		}
		await run(
			"Client bundle check",
			...tsx(
				"scripts/verify/check-client-bundle.ts",
				".output/public",
				".output/server",
			),
			env,
		);
		// One file at a time: the files share the seeded database and compare snapshots.
		await run(
			"Database tests",
			bin("vitest"),
			["run", "--no-file-parallelism", ...DATABASE_TESTS],
			env,
		);
		await run("Browser suite", bin("playwright"), ["test", ...playwrightArgs], {
			...env,
			...INVENTED_SERVICES,
			NODE_ENV: "production",
		});
		console.log("\n✔ Verification passed.");
	} finally {
		exness.stop();
		binance.stop();
		resend.stop();
		console.log(`\n▶ Cleanup: drop ${database}`);
		const [command, args] = tsx("scripts/db/cli.ts", "drop");
		const drop = await exec(command, args, env).catch((error: unknown) => {
			console.error(error);
			return { code: 1 };
		});
		if (drop.code !== 0) {
			process.exitCode = 1;
			console.error(
				`Cleanup failed. Drop ${database} by hand (npm run db:list).`,
			);
		}
	}
}

main(process.argv.slice(2)).catch((error) => {
	console.error(`\n✘ ${error instanceof Error ? error.message : error}`);
	console.error(
		"Evidence: playwright-report/ (open with `npx playwright show-report`) and test-results/ (traces, screenshots).",
	);
	process.exit(1);
});
