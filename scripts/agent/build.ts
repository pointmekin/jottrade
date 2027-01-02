import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { git, type Instance, proofEnv } from "./instance";

export const SERVER_ENTRY = ".output/server/index.mjs";
const ONE_AT_A_TIME = join(import.meta.dirname, "../one-at-a-time.sh");
const STAMP = ".output/proof-stamp";
const BUILD_INPUTS = [
	"src",
	"public",
	"vite.config.ts",
	"tsconfig.json",
	"package.json",
	"bun.lock",
	"scripts/quality/server-only.ts",
];

/** One hash of the files that go into the build, with the changes that are not committed. */
export function sourceStamp(root: string) {
	const files = [
		...new Set(
			git(
				root,
				"ls-files",
				"-co",
				"--exclude-standard",
				"--",
				...BUILD_INPUTS,
			).split("\n"),
		),
	]
		.filter((file) => existsSync(join(root, file)))
		.sort((a, b) => a.localeCompare(b, "en"));
	const hash = createHash("sha256");
	for (const file of files)
		hash.update(`${file}\0`).update(readFileSync(join(root, file)));
	return hash.digest("hex");
}

export function isBuildFresh(root: string) {
	const stamp = join(root, STAMP);
	return (
		existsSync(join(root, SERVER_ENTRY)) &&
		existsSync(stamp) &&
		readFileSync(stamp, "utf8") === sourceStamp(root)
	);
}

export function runLogged(
	instance: Instance,
	label: string,
	command: string,
	args: string[],
) {
	mkdirSync(instance.stateDir, { recursive: true });
	const log = join(instance.stateDir, `${label}.log`);
	const out = openSync(log, "w");
	return new Promise<void>((resolve, reject) => {
		const child = spawn(command, args, {
			cwd: instance.root,
			env: proofEnv(instance),
			stdio: ["ignore", out, out],
		});
		child.once("error", reject);
		child.once("close", (code) => {
			if (code === 0) return resolve();
			const tail = readFileSync(log, "utf8").split("\n").slice(-20).join("\n");
			reject(new Error(`${label} failed. Log: ${log}\n${tail}`));
		});
	});
}

/** Builds the production app. Returns false when the build already matches the source. */
export async function build(instance: Instance) {
	if (isBuildFresh(instance.root)) return false;
	// Before the build: a file that changes during it must make the build stale.
	const stamp = sourceStamp(instance.root);
	console.log(
		`Building ${instance.root}. The build waits while another checkout runs a heavy check.`,
	);
	await runLogged(instance, "build", "/bin/bash", [
		ONE_AT_A_TIME,
		join(instance.root, "node_modules/.bin/vite"),
		"build",
	]);
	writeFileSync(join(instance.root, STAMP), stamp);
	return true;
}

export function installDependencies(root: string) {
	if (existsSync(join(root, "node_modules"))) return;
	// eslint-disable-next-line sonarjs/no-os-command-from-path -- developer tooling: bun comes from the developer's own PATH, like in quality.sh.
	const result = spawnSync("bun", ["install", "--frozen-lockfile"], {
		cwd: root,
		encoding: "utf8",
	});
	if (result.status !== 0)
		throw new Error(`bun install failed in ${root}: ${result.stderr}`);
}
