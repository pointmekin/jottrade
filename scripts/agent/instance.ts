import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { localUrl } from "../db/local";

/** The app that one checkout runs for proof: its own port, database and folder. */
export type Instance = {
	root: string;
	port: number;
	url: string;
	database: string;
	databaseUrl: string;
	/** Session files, logs and the process record. */
	stateDir: string;
	evidenceDir: string;
};

const FIRST_PORT = 3200;
const PORTS = 600;

const cacheRoot = () =>
	process.env.JOTTRADE_PROOF_DIR ??
	join(homedir(), ".cache", "jottrade-verify");

export function instanceOf(checkout: string, chosenPort = 0): Instance {
	const root = realpathSync(checkout);
	const hash = createHash("sha256").update(root).digest("hex").slice(0, 8);
	const port = chosenPort || FIRST_PORT + (Number.parseInt(hash, 16) % PORTS);
	const database = `jottrade_test_proof_${hash}`;
	const stateDir = join(cacheRoot(), `${basename(root)}-${hash}`);
	return {
		root,
		port,
		url: `http://127.0.0.1:${port}`,
		database,
		databaseUrl: localUrl(database),
		stateDir,
		evidenceDir: join(stateDir, "evidence"),
	};
}

export const baseRoot = (instance: Instance) => join(instance.stateDir, "base");
export const recordFile = (instance: Instance) =>
	join(instance.stateDir, "process.json");
export const logFile = (instance: Instance) =>
	join(instance.stateDir, "app.log");
export const sessionFile = (instance: Instance, user: string) =>
	join(instance.stateDir, "sessions", `${user}.json`);

function secretOf(instance: Instance) {
	const file = join(instance.stateDir, "auth-secret");
	if (!existsSync(file)) {
		mkdirSync(instance.stateDir, { recursive: true });
		writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
	}
	return readFileSync(file, "utf8");
}

// A checkout can hold a copy of the owner's .env, which names a remote database
// and real services. An explicit value, also a blank one, always wins over it.
const BLANK_KEYS = [
	"DATABASE_URL_POOLER",
	"GOOGLE_CLIENT_ID",
	"GOOGLE_CLIENT_SECRET",
	"GCP_BUCKET_NAME",
	"GCP_SERVICE_ACCOUNT_KEY",
	"GEMINI_API_KEY",
	"RESEND_API_KEY",
	"EMAIL_FROM",
	"CRON_SECRET",
	"SIGN_UP_MODE",
	"JOTTRADE_DB_ALLOW_REMOTE_HOST",
];

export function proofEnv(instance: Instance): NodeJS.ProcessEnv {
	const inherited = { ...process.env };
	// The db CLI refuses NODE_ENV=production, and Vite picks its own mode.
	delete inherited.NODE_ENV;
	return {
		...inherited,
		...Object.fromEntries(BLANK_KEYS.map((key) => [key, ""])),
		DATABASE_URL: instance.databaseUrl,
		DATABASE_DRIVER: "pg",
		BETTER_AUTH_SECRET: secretOf(instance),
		BETTER_AUTH_URL: instance.url,
		AI_CONNECTIONS: "on",
		PORT: String(instance.port),
	};
}

export function git(root: string, ...args: string[]) {
	// eslint-disable-next-line sonarjs/no-os-command-from-path -- developer tooling: git comes from the developer's own PATH, like in quality.sh.
	const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
	if (result.status !== 0)
		throw new Error(`git ${args[0]} failed: ${result.stderr.trim()}`);
	return result.stdout.trim();
}
