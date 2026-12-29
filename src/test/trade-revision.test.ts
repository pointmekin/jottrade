import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
	(file) => /\.tsx?$/.test(file) && !file.startsWith("test/"),
);

/** The part of each trade update that sets the columns. */
function tradeUpdates(source: string) {
	const built = source
		.split(/\.update\((?:schema\.)?trades\)/)
		.slice(1)
		.map((rest) => rest.slice(0, rest.indexOf(".where(")));
	const raw = [...source.matchAll(/update trades\b.*? where /gis)].map(
		([statement]) => statement,
	);
	return [...built, ...raw];
}

describe("trade writes", () => {
	it("raise the edit revision or clear the revision of the review", () => {
		const updates = files.flatMap((file) =>
			tradeUpdates(readFileSync(join(SRC, file), "utf8")).map((set) => ({
				file,
				set,
			})),
		);
		expect(updates.length).toBeGreaterThan(10);
		// Without this, the review queue does not see that a reviewed trade changed.
		const missed = updates.filter(
			({ set }) =>
				!/editRevision:|edit_revision=|reviewedEditRevision: null/.test(set) &&
				!/^\s*\.set\(\{ groupedIntoId: \w+ \}\)\s*$/.test(set) &&
				// A restore must give back the same trade, with the same revision.
				!set
					.replace(/\/\/.*/g, "")
					.replace(/\s+/g, " ")
					.startsWith(" .set({ deletedAt: "),
		);
		expect(missed).toEqual([]);
	});
});
