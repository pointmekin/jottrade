// One JotTrade server in its own Compose project, with the files that the guide gives to the owner.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
	cpSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

const secret = () => randomBytes(32).toString("hex");

function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer()
			.once("error", reject)
			.listen(0, "127.0.0.1", () => {
				const address = server.address();
				server.close(() =>
					resolve(typeof address === "object" && address ? address.port : 0),
				);
			});
	});
}

/** Each file changes the one before it. */
export const COMPOSE_FILES = "compose.yaml:check.yaml";

type Settings = Record<string, string>;

export async function startServer(name: string, image: string, host: string) {
	const folder = mkdtempSync(join(tmpdir(), "jottrade-check-"));
	cpSync("self-host", folder, { recursive: true });
	// Asks for the health more often than the image does, so the check is short.
	writeFileSync(
		join(folder, "check.yaml"),
		"services: { app: { healthcheck: { interval: 2s } }, db: { healthcheck: { interval: 1s } } }",
	);
	const port = await freePort();
	const url = `http://${host}:${port}`;
	const project = `jottrade-check-${name}-${process.pid}`;
	const settings: Settings = {
		COMPOSE_PROJECT_NAME: project,
		JOTTRADE_IMAGE: image,
		JOTTRADE_PORT: String(port),
		BETTER_AUTH_SECRET: secret(),
		POSTGRES_PASSWORD: secret(),
		BETTER_AUTH_URL: url,
		SIGN_UP_MODE: "first",
		COMPOSE_FILE: COMPOSE_FILES,
	};
	const set = (changes: Settings) => {
		Object.assign(settings, changes);
		const lines = Object.entries(settings).map(
			([key, value]) => `${key}=${value}\n`,
		);
		writeFileSync(join(folder, ".env"), lines.join(""));
	};
	set({});

	const command = async (file: string, args: string[]) => {
		const { stdout } = await run(file, args, {
			cwd: folder,
			maxBuffer: 64 * 1024 * 1024,
		});
		return stdout;
	};
	const compose = (...args: string[]) =>
		command("docker", ["compose", ...args]);
	return {
		url,
		network: `${project}_default`,
		folder,
		set,
		compose,
		script: (file: string, ...args: string[]) => command("sh", [file, ...args]),
		up: () => compose("up", "--detach", "--wait", "--wait-timeout", "120"),
		logs: () => compose("logs", "--no-color", "app"),
		sql: async (text: string) =>
			(
				await compose(
					"exec",
					"-T",
					"db",
					"psql",
					"--username=jottrade",
					"--tuples-only",
					"--no-align",
					`--command=${text}`,
				)
			).trim(),
		/** "healthy", "unhealthy", "starting", or "" while the container restarts. */
		health: async () => {
			const line = await compose(
				"ps",
				"--all",
				"--format",
				"{{.Health}}",
				"app",
			);
			return line.trim();
		},
		tables: () =>
			compose(
				"exec",
				"-T",
				"db",
				"pg_dump",
				"--username=jottrade",
				"--schema-only",
				"--restrict-key=check",
				"jottrade",
			),
		remove: async () => {
			await compose("down", "--volumes", "--timeout", "1");
			rmSync(folder, { recursive: true });
		},
		env: () => readFileSync(join(folder, ".env"), "utf8"),
	};
}

export type JotTradeServer = Awaited<ReturnType<typeof startServer>>;
