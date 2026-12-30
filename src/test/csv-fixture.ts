import type { CsvFormat } from "@/lib/csv-format";
import { guessFormat } from "@/lib/csv-guess";
import { matchFileRows } from "@/lib/csv-match";
import { type FileScope, parseFileSource } from "@/lib/csv-source";
import { guessHeaderRow, readCsvRecords, tableOf } from "@/lib/csv-table";
import {
	ImportAction,
	type ImportCommitPlan,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import type {
	ExistingImportRecord,
	ImportIdentity,
} from "@/lib/import-matching";
import { buildImportPlan } from "@/lib/import-plan";

/** Invented files. No broker made them. */
export const COMMA_CSV = [
	"Symbol,Side,Qty,Open time,Entry price,Close time,Exit price,Net profit",
	"EURUSD,Buy,0.10,2026-04-13 09:00:00,1.1000,2026-04-13 10:00:00,1.1050,50.00",
	"XAUUSD,Sell,0.20,2026-04-14 09:00:00,2400.00,2026-04-14 10:30:00,2410.50,-210.00",
].join("\n");

export const SEMICOLON_CSV = [
	"Account report;;;;;;;",
	"Made on 30.04.2026;;;;;;;",
	"",
	"Instrument;Direction;Volume;Open date;Open price;Close date;Close price;Profit",
	"EURUSD;long;0,10;25/04/2026 09:00;1,085;25/04/2026 10:00;1,090;1.050,25",
	"EURUSD;short;0,10;03/04/2026 09:00;1,085;03/04/2026 10:00;1,090;-50,00",
	"Total;;;;;;;1.000,25",
].join("\n");

export const SCOPE: FileScope = {
	userId: "user-1",
	portfolioId: 1,
	accountCurrency: "USD",
	savedSymbols: [],
};

export function openTable(csv: string) {
	const records = readCsvRecords(csv);
	const headerRow = guessHeaderRow(records);
	return { headerRow, table: tableOf(records, headerRow) };
}

export async function readFile(csv: string, answers: Partial<CsvFormat> = {}) {
	const { headerRow, table } = openTable(csv);
	const format = { ...guessFormat(table), timeZone: "UTC", ...answers };
	return parseFileSource(SCOPE, { csv, headerRow, format });
}

/** A journal in memory, which takes the decided rows as the database does. */
export function openJournal() {
	const existing: ExistingImportRecord[] = [];
	const identities: ImportIdentity[] = [];
	const match = (rows: ImportPreviewRow[]) =>
		matchFileRows(rows, existing, identities);
	const write = (plan: ImportCommitPlan) => {
		const { after, fingerprint, sourceFingerprint, occurrence } = plan;
		if (!after || !fingerprint) return;
		const recordId = plan.recordId ?? existing.length + 1;
		const item = existing.find(({ id }) => id === recordId);
		if (item) {
			item.snapshot = after;
			item.revision += 1;
			for (const identity of identities)
				if (identity.recordId === recordId) identity.state = "superseded";
		} else
			existing.push({
				id: recordId,
				revision: 0,
				importHash: after.importHash,
				notes: null,
				snapshot: after,
				reason: "",
			});
		const state = "active";
		identities.push({
			fingerprint,
			sourceFingerprint,
			occurrence,
			recordId,
			state,
		});
	};
	const apply = (rows: ImportPreviewRow[]) => {
		const writes = new Set<ImportAction>([
			ImportAction.Insert,
			ImportAction.Correct,
		]);
		for (const plan of buildImportPlan(rows, []))
			if (writes.has(plan.action)) write(plan);
	};
	return { existing, identities, match, apply };
}
