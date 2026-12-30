import { describe, expect, it } from "vitest";
import { bulkChoices, leftOutText, rowsToRead } from "@/lib/csv-review";
import { ImportAction } from "@/lib/import-batch";
import { COMMA_CSV, openJournal, readFile, SEMICOLON_CSV } from "./csv-fixture";

const movedRows = async () => {
	const journal = openJournal();
	journal.apply(journal.match((await readFile(COMMA_CSV)).rows));
	const { rows } = await readFile(COMMA_CSV, { timeZone: "Asia/Bangkok" });
	return journal.match(rows);
};

describe("the review of a matched file", () => {
	it("names what is left out", async () => {
		const { rows } = await readFile(SEMICOLON_CSV);
		expect(leftOutText(rows)).toBe("Left out: 1 total or note at the end.");
		expect(leftOutText(rows.slice(0, 2))).toBeNull();
	});
	it("shows the rows that need an answer first", async () => {
		const { rows } = await readFile(COMMA_CSV.replace("Sell", "Sideways"));
		expect(rowsToRead(rows).map(({ rowNumber }) => rowNumber)).toEqual([3, 2]);
	});
	it("answers all the doubtful rows with one press", async () => {
		const rows = await movedRows();
		const choices = bulkChoices(rows, {});
		expect(choices.map(({ label }) => label)).toEqual([
			"Update the 2 recorded trades",
			"Add 2 as new trades",
			"Leave out 2 rows",
		]);
		expect(choices[0].decisions.map(({ targetId }) => targetId)).toEqual([
			1, 2,
		]);
	});
	it("offers nothing after the trader answered", async () => {
		const rows = await movedRows();
		const decisions = Object.fromEntries(
			rows.map(({ rowNumber }) => [
				rowNumber,
				{ rowNumber, action: ImportAction.Exclude },
			]),
		);
		expect(bulkChoices(rows, decisions)).toEqual([]);
	});
});
