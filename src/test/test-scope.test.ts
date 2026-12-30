import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const REPO = process.cwd();
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
let folder: string | undefined;

afterEach(() => {
	if (folder) rmSync(folder, { recursive: true, force: true });
	folder = undefined;
});

function collect(root: string, ...filters: string[]): string[] {
	const output = execFileSync(
		process.execPath,
		[
			resolve(REPO, "node_modules/vitest/vitest.mjs"),
			"list",
			"--filesOnly",
			"--root",
			root,
			"--config",
			resolve(REPO, "vitest.config.ts"),
			...filters,
		],
		{ cwd: root, encoding: "utf8" },
	);
	return output.split("\n").filter(Boolean).sort();
}

describe("the files that Vitest collects", () => {
	it("leaves out a nested worktree, also with a file name filter", () => {
		folder = realpathSync(mkdtempSync(join(tmpdir(), "jottrade-scope-")));
		writeFileSync(join(folder, "tsconfig.json"), "{}");
		for (const path of [
			"src/test/a.test.ts",
			"scripts/b.test.ts",
			"e2e/c.spec.ts",
			".claude/worktrees/old/src/test/a.test.ts",
			".claude/worktrees/old/e2e/c.spec.ts",
		]) {
			mkdirSync(dirname(join(folder, path)), { recursive: true });
			writeFileSync(join(folder, path), "throw new Error('collected');");
		}

		expect(collect(folder)).toEqual([
			"scripts/b.test.ts",
			"src/test/a.test.ts",
		]);
		expect(collect(folder, "src/test/a.test.ts")).toEqual([
			"src/test/a.test.ts",
		]);
	}, 30_000);

	it("has each tracked test outside e2e/", () => {
		// eslint-disable-next-line sonarjs/no-os-command-from-path -- developer tooling: git comes from the developer's own PATH, like in quality.sh.
		const tracked = execFileSync("git", ["ls-files", "-z"], {
			encoding: "utf8",
		})
			.split("\0")
			.filter((path) => TEST_FILE.test(path) && !path.startsWith("e2e/"))
			.filter((path) => existsSync(path));
		const collected = new Set(collect(REPO));

		expect(tracked.length).toBeGreaterThan(0);
		expect(tracked.filter((path) => !collected.has(path))).toEqual([]);
	}, 30_000);
});
