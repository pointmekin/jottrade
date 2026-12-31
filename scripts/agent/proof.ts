import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Capture } from "./capture";
import { compare, evidenceOf, type Pair, removeBase, shoot } from "./evidence";
import { type Instance, instanceOf } from "./instance";
import { doctor, down, up } from "./lifecycle";
import { query } from "./query";
import { runScenario, SCENARIOS } from "./scenarios";
import { seedUserNames } from "./sessions";
import { parseShotList } from "./shots";

const USAGE = `Usage: npm run proof -- <command>

  up [--reset]         Build and start this checkout's own app and database, and
                       sign in the seed users. --reset restores the seed data.
  doctor               Is the instance worth driving? Reads only.
  scenario <name>      Add a known state: ${Object.keys(SCENARIOS).join(", ")}.
  shoot <shots.json>   Take the "after" pictures of this checkout.
  compare <shots.json> Take the same pictures on the base commit and on this
                       checkout. Resets both databases.
  db "<sql>"           Run one read-only query, to prove what the app saved.
  env                  Print the address, the database and the folders.
  down [--all]         Stop the app. --all also drops the databases and removes
                       the base checkout. The evidence stays.

Seed users: ${seedUserNames.join(", ")}.`;

const root = join(import.meta.dirname, "../..");

function readList(file: string | undefined) {
	if (!file) throw new Error(USAGE);
	return parseShotList(readFileSync(file, "utf8"));
}

function report(captures: Capture[]) {
	for (const { file, problems } of captures)
		for (const problem of problems) console.error(`FAIL  ${file}\n${problem}`);
	return captures.every(({ problems }) => problems.length === 0);
}

async function runDoctor(instance: Instance) {
	const findings = await doctor(instance);
	for (const { check, problem, fix } of findings)
		console.log(
			problem ? `FAIL  ${check}: ${problem} -> ${fix}` : `ok    ${check}`,
		);
	return findings.every(({ problem }) => !problem);
}

async function runShoot(instance: Instance, file: string | undefined) {
	const captures = await shoot(instance, readList(file));
	for (const { file: picture } of captures) console.log(picture);
	return report(captures);
}

function describe({ id, before, difference }: Pair) {
	if (!before) return `new      ${id}`;
	if (!difference) return `failed   ${id}`;
	const { share, area } = difference;
	if (share === 0) return `same     ${id}`;
	const where = area
		? `in ${area.width}x${area.height} at ${area.x},${area.y}`
		: "the pictures have different sizes";
	return `changed  ${id}  ${(share * 100).toFixed(2)}% of the pixels, ${where}`;
}

async function runCompare(instance: Instance, file: string | undefined) {
	const list = readList(file);
	const { pairs, commit } = await compare(instance, list);
	console.log(
		`Base ${commit.slice(0, 7)}. Pictures: ${evidenceOf(instance, list)}`,
	);
	for (const pair of pairs) console.log(describe(pair));
	const isAfterGood = report(pairs.map(({ after }) => after));
	// A problem on the base can be the bug that this branch fixes.
	for (const { before } of pairs)
		for (const problem of before?.problems ?? [])
			console.warn(`On the base only a warning: ${before?.file}\n${problem}`);
	return isAfterGood;
}

function printEnv(instance: Instance) {
	console.log(
		`app       ${instance.url}\ndatabase  ${instance.database}\nevidence  ${instance.evidenceDir}\nsessions  ${join(instance.stateDir, "sessions")}`,
	);
}

async function main([command, ...args]: string[]): Promise<boolean> {
	const instance = instanceOf(root, Number(process.env.JOTTRADE_PROOF_PORT));
	switch (command) {
		case "up":
			await up(instance, { reset: args.includes("--reset") });
			printEnv(instance);
			return true;
		case "doctor":
			return runDoctor(instance);
		case "scenario":
			await runScenario(instance, args[0]);
			console.log(`Ready. Use "user": "${SCENARIOS[args[0]].user}".`);
			return true;
		case "shoot":
			return runShoot(instance, args[0]);
		case "compare":
			return runCompare(instance, args[0]);
		case "db":
			console.log(JSON.stringify(await query(instance, args[0]), null, 2));
			return true;
		case "env":
			printEnv(instance);
			return true;
		case "down": {
			const isAll = args.includes("--all");
			if (isAll) await removeBase(instance);
			const pid = await down(instance, { drop: isAll });
			console.log(pid ? `Stopped ${pid}.` : "Nothing ran.");
			console.log(`Evidence stays in ${instance.evidenceDir}`);
			return true;
		}
		default:
			throw new Error(USAGE);
	}
}

main(process.argv.slice(2))
	.then((isGood) => process.exit(isGood ? 0 : 1))
	.catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : error);
		process.exit(2);
	});
