import { describe, expect, it } from "vitest";
import { READ_BEFORE_REASON } from "@/lib/csv-match";
import { ImportAction } from "@/lib/import-batch";
import { TradeStatus } from "@/lib/trade";
import { COMMA_CSV, openJournal, readFile } from "./csv-fixture";

const HEAD =
	"Symbol,Side,Qty,Open time,Entry price,Close time,Exit price,Net profit";
const actions = (rows: { action: ImportAction }[]) =>
	rows.map(({ action }) => action);

describe("the match rule for trades without a number", () => {
	it("adds nothing when the same file comes twice", async () => {
		const journal = openJournal();
		const { rows } = await readFile(COMMA_CSV);
		journal.apply(journal.match(rows));
		expect(actions(journal.match(rows))).toEqual(["duplicate", "duplicate"]);
	});
	it("asks nothing for two weeks with the same symbols", async () => {
		const journal = openJournal();
		journal.apply(journal.match((await readFile(COMMA_CSV)).rows));
		const next = COMMA_CSV.replaceAll("04-13", "04-20").replaceAll(
			"04-14",
			"04-21",
		);
		expect(actions(journal.match((await readFile(next)).rows))).toEqual([
			"insert",
			"insert",
		]);
	});
	it("asks when the same file is read in another time zone", async () => {
		const journal = openJournal();
		journal.apply(journal.match((await readFile(COMMA_CSV)).rows));
		const { rows } = await readFile(COMMA_CSV, { timeZone: "Asia/Bangkok" });
		const matched = journal.match(rows);
		expect(actions(matched)).toEqual(["ambiguous", "ambiguous"]);
		expect(matched[0].reason).toBe(READ_BEFORE_REASON);
		expect(matched[0].candidates).toHaveLength(1);
	});
	it("closes an open trade with the next file, and keeps it as one trade", async () => {
		const journal = openJournal();
		const file = (close: string) =>
			`${HEAD}\nEURUSD,Buy,0.10,2026-04-13 09:00:00,1.1000,${close}`;
		const open = (await readFile(file(",,"))).rows;
		journal.apply(journal.match(open));
		const closed = journal.match(
			(await readFile(file("2026-04-20 10:00:00,1.1050,50.00"))).rows,
		);
		expect(closed[0]).toMatchObject({
			action: ImportAction.Correct,
			targetId: 1,
		});
		journal.apply(closed);
		expect(journal.existing).toHaveLength(1);
		expect(journal.existing[0].snapshot).toMatchObject({
			status: TradeStatus.Closed,
		});
		// The older file again must not open the trade.
		expect(actions(journal.match(open))).not.toContain(ImportAction.Correct);
		expect(actions(journal.match(open))).not.toContain(ImportAction.Insert);
	});
	it("asks about a trade that another source recorded", async () => {
		const journal = openJournal();
		const { rows } = await readFile(COMMA_CSV);
		journal.apply(journal.match(rows));
		const renamed = COMMA_CSV.replace("Net profit", "Result").replace(
			"09:00:00,1.1000",
			"09:00:20,1.1000",
		);
		const [near] = journal.match((await readFile(renamed)).rows);
		expect(near.action).toBe(ImportAction.Ambiguous);
		expect(near.reason).toMatch(/looks like a trade that you already have/);
	});
	it("asks about equal rows in one file", async () => {
		const row = COMMA_CSV.split("\n")[1];
		const { rows } = await readFile([HEAD, row, row].join("\n"));
		expect(actions(openJournal().match(rows))).toEqual([
			"ambiguous",
			"ambiguous",
		]);
	});
	it("never adds a trade in the bin again", async () => {
		const journal = openJournal();
		const { rows } = await readFile(COMMA_CSV);
		journal.apply(journal.match(rows));
		journal.existing[0].isInBin = true;
		expect(actions(journal.match(rows))[0]).toBe(ImportAction.Duplicate);
	});
});
