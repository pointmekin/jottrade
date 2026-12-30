import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ImportKind } from "@/lib/import-batch";
import { parseImportSource, readImportCsv } from "@/lib/import-source";

describe("the identity of an Exness row", () => {
	// Stored rows have these values. They come from the code before files with matched columns.
	it("stays the same, so an old import still knows its rows", async () => {
		const csv = readFileSync("e2e/fixtures/exness-trades.csv", "utf8");
		const { rows, fields } = readImportCsv(csv);
		const parsed = await parseImportSource(
			"user-1",
			1,
			ImportKind.Trades,
			"USD",
			rows,
			fields,
		);
		expect(
			parsed.map(({ fingerprint, legacyHash }) => [fingerprint, legacyHash]),
		).toEqual([
			[
				"8a4e7af0ea1a2f4fbbcd1d61cad9d5cf9f69f0b16e54be1e2892a0ba27e6e939",
				"ac76e1878b250cda7678d61e1c3ee4d59a6ea3044eb49200fc0ea1b564d10840",
			],
			[
				"dfc20c3dade8c702d30f2e6f5c0d69b0c8355e63d403e9c92b04a40569ede852",
				"2f29348172c37e08d3c2c5186ae1a73ed3791b229d82ac35124220340a70d595",
			],
		]);
	});
});
