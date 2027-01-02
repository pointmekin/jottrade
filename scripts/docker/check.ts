// Starts real servers from an image, with the files in self-host/, and checks
// what docs/self-hosting.md promises. CI runs it (.github/workflows/image.yml).
//
//   bun run image:check <image> [<older image> [<journal.ts of the older version>]]
//
// With an older image, the trades are saved on it before the change to <image>.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import playwright from "@playwright/test/package.json";
import { COMPOSE_FILES, type JotTradeServer, startServer } from "./compose";

const run = promisify(execFile);
const JOURNAL = "scripts/docker/journal.ts";
const [image, olderImage = image, olderJournal = JOURNAL] =
	process.argv.slice(2);
if (!image) throw new Error("Give the image: bun run image:check <image>");

const servers: JotTradeServer[] = [];
const startedAt = Date.now();
const done = (text: string) =>
	console.log(`✔ ${Math.round((Date.now() - startedAt) / 1000)}s ${text}`);

// The browser gives this name only what it gives to an address in a home network.
const HOME_NETWORK = "journal.example.com";

async function start(name: string, from = image, host = HOME_NETWORK) {
	const server = await startServer(name, from, host);
	servers.push(server);
	return server;
}

// The browser runs in a container. Chromium stops its connections when a network
// of its computer changes, and on Linux each container that starts is a change.
async function journal(
	action: "save" | "read",
	server: JotTradeServer,
	{ file = JOURNAL, address = server.url, target = "app:3000" } = {},
) {
	const { stdout } = await run("docker", [
		"run",
		"--rm",
		"--ipc=host",
		`--network=${server.network}`,
		`--volume=${resolve("node_modules")}:/check/node_modules:ro`,
		`--volume=${resolve(file)}:/check/journal.ts:ro`,
		"--workdir=/check",
		`mcr.microsoft.com/playwright:v${playwright.version}-noble`,
		...["node", "journal.ts", action, address, target],
	]);
	return JSON.parse(stdout);
}

async function until(label: string, isTrue: () => Promise<boolean>) {
	const deadline = Date.now() + 120_000;
	while (!(await isTrue())) {
		if (Date.now() > deadline) throw new Error(`Not in 2 minutes: ${label}`);
		await sleep(1_000);
	}
}

const isHealthy = (server: JotTradeServer) => async () =>
	(await server.health()) === "healthy";

const containerOf = (server: JotTradeServer) =>
	server.compose("ps", "--all", "--quiet", "app");

function settingIn(env: string, name: string) {
	const line = env.split("\n").find((text) => text.startsWith(`${name}=`));
	return line?.slice(name.length + 1) ?? "";
}

async function updateKeepsResults(server: JotTradeServer) {
	await server.up();
	const before = await journal("save", server, { file: olderJournal });
	const oldContainer = await containerOf(server);
	server.set({ JOTTRADE_IMAGE: image });
	await server.compose("up", "--detach", "--wait", "--force-recreate");
	assert.notEqual(await containerOf(server), oldContainer);
	assert.deepEqual(await journal("read", server), before);
	done(`the same results after new containers: ${JSON.stringify(before)}`);
	return before;
}

async function databaseRestart(server: JotTradeServer) {
	const container = await containerOf(server);
	await server.compose("stop", "db");
	await until(
		"unhealthy without the database",
		async () => (await server.health()) === "unhealthy",
	);
	await server.compose("start", "db");
	await until("healthy after the database is back", isHealthy(server));
	assert.equal(await containerOf(server), container);
	done("unhealthy without the database, and healthy when it is back");
}

async function serverStop(server: JotTradeServer) {
	const id = (await containerOf(server)).trim();
	const restarts = async () => {
		const format = "--format={{.RestartCount}}";
		return Number((await run("docker", ["inspect", format, id])).stdout);
	};
	const before = await restarts();
	await server
		.compose("exec", "-T", "app", "pkill", "-KILL", "node")
		.catch(() => {});
	await until("a restart", async () => (await restarts()) > before);
	await until("healthy after the restart", isHealthy(server));
	done("the container starts again when the server stops");
}

async function backupAndRestore(
	server: JotTradeServer,
	target: JotTradeServer,
	results: unknown,
) {
	const text = await server.script("backup.sh");
	const [file] = text.match(/backups\/\S+\.tar/) ?? [];
	assert.ok(file, text);
	cpSync(join(server.folder, file), join(target.folder, "copy.tar"));
	await assert.rejects(target.script("restore.sh", "copy.tar"), {
		stderr: /another BETTER_AUTH_SECRET/,
	});
	target.set({
		BETTER_AUTH_SECRET: settingIn(server.env(), "BETTER_AUTH_SECRET"),
	});
	await target.script("restore.sh", "copy.tar");
	assert.deepEqual(await journal("read", target), results);
	done("a backup, restored on another server with the same secret");
}

async function dailySync(server: JotTradeServer) {
	await until("the daily broker sync", async () =>
		(await server.logs()).includes('Daily broker sync: {"synced":0'),
	);
	done("the daily broker sync runs");
}

async function updates() {
	const [updated, empty] = await Promise.all([
		start("updated", olderImage, "localhost"),
		start("empty"),
	]);
	const [results] = await Promise.all([
		updateKeepsResults(updated),
		empty.up(),
	]);
	assert.equal(await updated.tables(), await empty.tables());
	done("the same tables on an updated and on an empty database");
	await backupAndRestore(updated, empty, results);
	updated.set({ JOTTRADE_IMAGE: olderImage });
	await updated.up();
	assert.deepEqual(
		await journal("read", updated, { file: olderJournal }),
		results,
	);
	done("the older image works with the new tables");
}

/** The files for automatic tools name this server, never the hosted app. */
async function publicFiles(server: JotTradeServer) {
	const { port } = new URL(server.url);
	const read = async (path: string) => {
		const answer = await fetch(`http://127.0.0.1:${port}${path}`);
		assert.equal(answer.status, 200, path);
		return {
			type: answer.headers.get("content-type"),
			text: await answer.text(),
		};
	};
	const own = new URL(server.url).origin;
	for (const path of ["/robots.txt", "/sitemap.xml", "/llms.txt"]) {
		const { text } = await read(path);
		assert.ok(text.includes(own), `${path} names ${own}`);
		assert.ok(!text.includes("jottrade.vercel.app"), path);
	}
	const { type, text } = await read("/llms.txt");
	assert.match(type ?? "", /^text\/plain/);
	assert.match(text, /This server has no connection for AI tools/);
	assert.match((await read("/ai-tools")).text, /What can my AI tool look up/);
	done("the files for automatic tools name this server");
}

async function interruptions() {
	const server = await start("interruptions");
	await server.up();
	const results = await journal("save", server);
	done(`a sign-up and trades on a phone page without HTTPS, at ${server.url}`);
	await publicFiles(server);
	await databaseRestart(server);
	await serverStop(server);
	assert.deepEqual(await journal("read", server), results);
}

async function call(server: JotTradeServer, path: string, origin: string) {
	const { port } = new URL(server.url);
	return fetch(`http://127.0.0.1:${port}/api/auth/${path}/email`, {
		method: "POST",
		headers: { "content-type": "application/json", origin },
		body: JSON.stringify({
			name: "Second Person",
			email: "second@example.com",
			password: "invented-check-password",
		}),
	});
}

async function secondAddress(server: JotTradeServer) {
	const second = "http://second.example.com:3000";
	assert.equal((await call(server, "sign-in", second)).status, 403);
	server.set({ BETTER_AUTH_TRUSTED_ORIGINS: second });
	await server.up();
	assert.equal((await call(server, "sign-in", second)).status, 200);
	assert.equal((await call(server, "sign-in", server.url)).status, 200);
	done("a second address works with BETTER_AUTH_TRUSTED_ORIGINS");
}

/** A start that must fail. Returns the log of the server. */
async function failedStart(server: JotTradeServer) {
	await assert.rejects(server.up());
	assert.notEqual(await server.health(), "healthy");
	return server.logs();
}

async function wrongPassword(server: JotTradeServer) {
	const password = settingIn(server.env(), "POSTGRES_PASSWORD");
	server.set({ POSTGRES_PASSWORD: "wrong" });
	const log = await failedStart(server);
	assert.match(log, /did not start: no connection to the database: password/);
	server.set({ POSTGRES_PASSWORD: password });
	await server.up();
	done("not healthy with a wrong database password");
}

/** One more migration, which deletes the trades and then fails. */
function writeBrokenMigration(folder: string) {
	cpSync("drizzle", join(folder, "drizzle"), { recursive: true });
	const path = join(folder, "drizzle/meta/_journal.json");
	const steps = JSON.parse(readFileSync(path, "utf8"));
	const last = steps.entries.at(-1);
	steps.entries.push({ ...last, when: last.when + 1, tag: "9999_broken" });
	writeFileSync(path, JSON.stringify(steps));
	writeFileSync(
		join(folder, "drizzle/9999_broken.sql"),
		'DROP TABLE "trades" CASCADE;--> statement-breakpoint\nSELECT "no_such_column";',
	);
	writeFileSync(
		join(folder, "broken.yaml"),
		"services: { app: { volumes: [./drizzle:/app/drizzle:ro] } }",
	);
}

async function failedMigration(server: JotTradeServer) {
	const read = () =>
		server.sql(
			'select (select count(*) from trades), (select count(*) from "user"), (select count(*) from drizzle.__drizzle_migrations)',
		);
	await server.sql(
		"insert into trades (user_id, portfolio_id, symbol, side, entry_date) select user_id, id, 'KEPT', 'LONG', now() from portfolios",
	);
	const before = await read();
	writeBrokenMigration(server.folder);
	server.set({ COMPOSE_FILE: `${COMPOSE_FILES}:broken.yaml` });
	const log = await failedStart(server);
	assert.match(log, /a database migration failed: column "no_such_column"/);
	assert.match(log, /Your data is as before/);
	assert.equal(await read(), before);
	server.set({ COMPOSE_FILE: COMPOSE_FILES });
	await server.up();
	done(`a failed migration stops the start and keeps the data (${before})`);
}

async function failures() {
	const server = await start("failures");
	const example = readFileSync(join(server.folder, "example.env"), "utf8");
	server.set({ BETTER_AUTH_SECRET: settingIn(example, "BETTER_AUTH_SECRET") });
	assert.match(await failedStart(server), /openssl rand -hex 32/);
	done("the example secret stops the start");
	server.set({ BETTER_AUTH_SECRET: randomBytes(32).toString("hex") });
	await server.up();
	assert.equal((await call(server, "sign-up", server.url)).status, 200);
	await secondAddress(server);
	await wrongPassword(server);
	await failedMigration(server);
}

// Runs in a container of its own, so each person has another network address.
const SIGN_IN_MANY_TIMES = `
const [, address, times] = process.argv;
const answers = [];
for (let i = 0; i < Number(times); i += 1) {
	const answer = await fetch(address + "/api/auth/sign-in/email", {
		method: "POST",
		headers: { origin: address, "content-type": "application/json", "x-forwarded-for": "192.0.2." + i },
		body: JSON.stringify({ email: "person@example.com", password: "invented-check-password" }),
	});
	answers.push(answer.status);
}
console.log(answers.join(" "));`;

async function twoPeopleBehindProxy() {
	const server = await start("proxy");
	const domain = "journal.internal";
	const address = `https://${domain}`;
	writeFileSync(
		join(server.folder, "proxy.yaml"),
		`services:
  app: { ports: !reset [] }
  proxy:
    ports: !reset []
    networks: { default: { aliases: [${domain}] } }`,
	);
	server.set({
		COMPOSE_FILE: `${COMPOSE_FILES}:proxy.yaml`,
		COMPOSE_PROFILES: "https",
		JOTTRADE_DOMAIN: domain,
		BETTER_AUTH_URL: address,
		SIGN_UP_MODE: "open",
	});
	await server.up();
	await journal("save", server, { address, target: "proxy:443" });
	const signIn = async (times: number) => {
		const text = await server.compose(
			...[
				"run",
				"--rm",
				"--no-deps",
				"-T",
				"--env=NODE_TLS_REJECT_UNAUTHORIZED=0",
				"app",
			],
			...[
				"node",
				"--no-warnings",
				"--input-type=module",
				"--eval",
				SIGN_IN_MANY_TIMES,
			],
			...["--", address, String(times)],
		);
		return text.trim();
	};
	// The limit is three tries in ten seconds for each network address.
	const [many, once] = await Promise.all([signIn(5), signIn(1)]);
	assert.equal(many, "200 200 200 429 429");
	assert.equal(once, "200");
	done("two people sign in at the same time behind the proxy, over HTTPS");
	await dailySync(server);
}

const results = await Promise.allSettled([
	updates(),
	interruptions(),
	failures(),
	twoPeopleBehindProxy(),
]);
for (const result of results) {
	if (result.status === "fulfilled") continue;
	process.exitCode = 1;
	const { reason } = result;
	// A failed command has its error text in the message, and also in each field.
	console.error(reason.cmd ? reason.message : reason);
}
for (const server of servers) {
	if (process.exitCode)
		console.error(server.url, await server.logs().catch(String));
}
await Promise.all(servers.map((server) => server.remove()));
