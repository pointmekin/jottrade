import { spawn, spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { databaseExists } from "../db/database";
import { startServer } from "../db/server";
import { requireTarget } from "../db/target";
import { build, isBuildFresh, runLogged } from "./build";
import { type Instance, logFile, proofEnv, recordFile } from "./instance";
import { sessionProblems, signInAll } from "./sessions";

const SERVE = join(import.meta.dirname, "serve.ts");
const START_TIMEOUT_MS = 30_000;

export const targetOf = (instance: Instance) =>
	requireTarget({ DATABASE_URL: instance.databaseUrl });

/** The process of this checkout, or undefined. Another process can get an old pid, so the command must match too. */
export function runningPid(instance: Instance) {
	if (!existsSync(recordFile(instance))) return undefined;
	const { pid } = JSON.parse(readFileSync(recordFile(instance), "utf8")) as {
		pid: number;
	};
	const command = spawnSync(
		"/bin/ps",
		["-ww", "-o", "command=", "-p", `${pid}`],
		{
			encoding: "utf8",
		},
	).stdout;
	return command.includes(SERVE) && command.includes(instance.root)
		? pid
		: undefined;
}

export async function isAnswering(instance: Instance) {
	try {
		const response = await fetch(`${instance.url}/api/health`, {
			signal: AbortSignal.timeout(5000),
		});
		return response.ok;
	} catch {
		return false;
	}
}

async function waitUntil(check: () => Promise<boolean> | boolean) {
	const deadline = Date.now() + START_TIMEOUT_MS;
	while (!(await check())) {
		if (Date.now() > deadline) return false;
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	return true;
}

export async function stop(instance: Instance) {
	const pid = runningPid(instance);
	if (pid) {
		process.kill(pid, "SIGTERM");
		if (!(await waitUntil(() => runningPid(instance) === undefined)))
			throw new Error(`Process ${pid} did not stop.`);
	}
	rmSync(recordFile(instance), { force: true });
	return pid;
}

async function start(instance: Instance) {
	if (await isAnswering(instance))
		throw new Error(
			`Another process uses port ${instance.port}. Set JOTTRADE_PROOF_PORT to a free port. Do not stop a process that you did not start.`,
		);
	const out = openSync(logFile(instance), "w");
	const child = spawn(
		process.execPath,
		["--import", "tsx", SERVE, instance.root],
		{
			cwd: join(import.meta.dirname, "../.."),
			detached: true,
			env: proofEnv(instance),
			stdio: ["ignore", out, out],
		},
	);
	child.unref();
	writeFileSync(recordFile(instance), JSON.stringify({ pid: child.pid }));
	const isUp = await waitUntil(
		async () => child.exitCode !== null || (await isAnswering(instance)),
	);
	if (!isUp || child.exitCode !== null)
		throw new Error(
			`The app did not start on ${instance.url}. Log: ${logFile(instance)}\n${readFileSync(logFile(instance), "utf8").slice(-2000)}`,
		);
}

/** The checkout's own scripts/db, so its seed data fits its own schema. */
const database = (instance: Instance, command: "reset" | "migrate" | "drop") =>
	runLogged(instance, "database", process.execPath, [
		"--import",
		"tsx",
		"scripts/db/cli.ts",
		command,
	]);

export async function up(instance: Instance, { reset }: { reset: boolean }) {
	mkdirSync(instance.stateDir, { recursive: true });
	await startServer();
	const isNew = !(await databaseExists(targetOf(instance)));
	const isBuilt = isBuildFresh(instance.root);
	if (reset || isNew || !isBuilt) await stop(instance);
	await Promise.all([
		database(instance, reset || isNew ? "reset" : "migrate"),
		build(instance),
	]);
	if (!runningPid(instance)) await start(instance);
	await signInAll(instance);
}

export async function down(instance: Instance, { drop }: { drop: boolean }) {
	const pid = await stop(instance);
	if (drop && (await databaseExists(targetOf(instance)))) {
		await database(instance, "drop");
		rmSync(join(instance.stateDir, "sessions"), {
			recursive: true,
			force: true,
		});
	}
	return pid;
}

type Finding = { check: string; problem?: string; fix?: string };

/** Reads only. A finding with a problem means that the instance is not worth driving. */
export async function doctor(instance: Instance): Promise<Finding[]> {
	const up = "npm run proof -- up";
	const exists = await databaseExists(targetOf(instance)).catch(() => false);
	const pid = runningPid(instance);
	const isUp = await isAnswering(instance);
	const findings: Finding[] = [
		{
			check: `database ${instance.database}`,
			problem: exists ? undefined : "is not there, or PostgreSQL is stopped",
			fix: up,
		},
		{
			check: `app process of ${instance.root}`,
			problem: pid ? undefined : "does not run",
			fix: up,
		},
		{
			check: `${instance.url}/api/health`,
			problem: isUp ? undefined : "does not answer",
			fix: `${up}, then read ${logFile(instance)}`,
		},
		{
			check: "build matches the source",
			problem: isBuildFresh(instance.root) ? undefined : "is older",
			fix: up,
		},
	];
	if (!isUp || !pid) return findings;
	const sessions = await sessionProblems(instance);
	return [
		...findings,
		{
			check: "sessions of the seed users",
			problem: sessions.length ? sessions.join(", ") : undefined,
			fix: up,
		},
	];
}
