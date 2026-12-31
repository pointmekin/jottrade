import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { installDependencies } from "./build";
import { type Capture, capture, PIXEL_SCALE } from "./capture";
import { type Difference, differenceOf } from "./difference";
import { baseRoot, git, type Instance, instanceOf } from "./instance";
import { doctor, down, up } from "./lifecycle";
import { runScenario } from "./scenarios";
import { framesOf, type ShotList } from "./shots";

const BASE_BRANCH = "origin/dev";

export const evidenceOf = (instance: Instance, list: ShotList) =>
	join(instance.evidenceDir, list.name);

async function prepare(instance: Instance, list: ShotList) {
	for (const scenario of list.scenarios) await runScenario(instance, scenario);
}

/** The publish script refuses a ".failed.png", so a bad picture cannot reach a pull request. */
function setFailedAside(result: Capture): Capture {
	const failed = result.file.replace(/\.png$/, ".failed.png");
	rmSync(failed, { force: true });
	if (result.problems.length === 0) return result;
	renameSync(result.file, failed);
	return { ...result, file: failed };
}

export async function shoot(
	instance: Instance,
	list: ShotList,
	now = new Date(),
) {
	const problems = (await doctor(instance)).filter(({ problem }) => problem);
	if (problems.length) {
		const reasons = problems.map(
			({ check, problem }) => `${check}: ${problem}`,
		);
		throw new Error(
			`The instance is not ready. Run: npm run proof -- up\n${reasons.join("\n")}`,
		);
	}
	await prepare(instance, list);
	const folder = evidenceOf(instance, list);
	const captures = await capture(
		instance,
		framesOf(list).map((frame) => ({
			frame,
			steps: frame.steps,
			file: join(folder, `after-${frame.id}.png`),
		})),
		now,
	);
	return captures.map(setFailedAside);
}

/** A second checkout at the commit where the branch started, with its own port and database. */
function baseInstance(instance: Instance) {
	const root = baseRoot(instance);
	const commit = git(instance.root, "merge-base", BASE_BRANCH, "HEAD");
	mkdirSync(instance.stateDir, { recursive: true });
	if (!existsSync(root))
		git(instance.root, "worktree", "add", "--detach", root, commit);
	else if (git(root, "rev-parse", "HEAD") !== commit)
		git(root, "checkout", "--detach", commit);
	installDependencies(root);
	return { base: instanceOf(root), commit };
}

export type Pair = {
	id: string;
	before?: Capture;
	after: Capture;
	/** Undefined when one side is missing or failed. */
	difference?: Difference;
};

async function addDifferences(pairs: Pair[]) {
	const browser = await chromium.launch({ channel: "chromium" });
	try {
		for (const pair of pairs) {
			if (!pair.before || pair.after.problems.length) continue;
			pair.difference = await differenceOf(
				browser,
				pair.before.file,
				pair.after.file,
				PIXEL_SCALE,
			);
		}
	} finally {
		await browser.close();
	}
	return pairs;
}

/** Takes the same shots on the base commit and on this checkout. */
export async function compare(instance: Instance, list: ShotList) {
	const { base, commit } = baseInstance(instance);
	const folder = evidenceOf(instance, list);
	rmSync(folder, { recursive: true, force: true });
	await Promise.all([up(base, { reset: true }), up(instance, { reset: true })]);
	const before = framesOf(list)
		.filter((frame) => !frame.isNew)
		.map((frame) => ({
			frame,
			steps: frame.baseSteps,
			file: join(folder, `before-${frame.id}.png`),
		}));
	const now = new Date();
	const [befores, afters] = await Promise.all([
		prepare(base, list).then(() => capture(base, before, now)),
		shoot(instance, list, now),
	]);
	await down(base, { drop: false });
	const pairs = await addDifferences(
		afters.map((after) => ({
			id: after.id,
			before: befores.find(({ id }) => id === after.id),
			after,
		})),
	);
	return { pairs, commit };
}

export async function removeBase(instance: Instance) {
	const root = baseRoot(instance);
	if (!existsSync(root)) return;
	await down(instanceOf(root), { drop: true });
	git(instance.root, "worktree", "remove", "--force", root);
}
