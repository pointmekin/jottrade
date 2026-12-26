import Papa from "papaparse";
import { BROKER_INFO, Broker } from "./broker";
import { BROKER_NAME_COLUMN, BROKER_RECORD_COLUMN } from "./broker-ledger";
import {
	type CsvRow,
	IMPORT_DATE_ISSUE,
	importAmount,
	importUtcDate,
	normalizeImportHeader,
	type ParsedImportRow,
	quoteImportColumns,
} from "./import-values";
/** The ID and the comment of an account entry in an Exness statement. */
export const REFERENCE_COLUMN = "Reference";
export type ImportedAdjustment = {
	symbol: string;
	type: string;
	lots: string;
	positionId: string;
	exDate: string;
	adjustmentDay: string;
	occurredAt: string;
	dividendRate: string;
	amount: number;
	amountDecimal: string;
	note: string;
	reference?: string;
	brokerRecordId?: string;
	brokerName?: string;
};
export const ADJUSTMENT_IMPORT_HEADERS = [
	"Symbol",
	"Type",
	"Lots",
	"Position ID",
	"Ex-date",
	"Adjustment day",
	"Adjustment date",
	"Dividend rate",
	"Adjustment",
	"Export warning",
	REFERENCE_COLUMN,
	BROKER_RECORD_COLUMN,
	BROKER_NAME_COLUMN,
];
export const ADJUSTMENT_REQUIRED_HEADERS = [
	"Adjustment date",
	"Adjustment",
] as const;
function originOf(
	brokerRecordId: string,
	brokerName: string,
	reference: string,
) {
	if (reference) return `Exness ${reference}`;
	if (!brokerRecordId) return "Exness adjustment";
	return brokerName === Broker.Binance
		? BROKER_INFO[Broker.Binance].name
		: BROKER_INFO[Broker.Exness].name;
}
export function parseAdjustmentRows(
	rows: CsvRow[],
	fields: string[],
): ParsedImportRow<ImportedAdjustment>[] {
	const column = (name: string) =>
		fields.find(
			(field) => normalizeImportHeader(field) === normalizeImportHeader(name),
		);
	const missing = ADJUSTMENT_REQUIRED_HEADERS.filter((name) => !column(name));
	if (missing.length === ADJUSTMENT_REQUIRED_HEADERS.length)
		throw Error(
			"This file is not an Exness adjustment CSV. Create the file with the export script above. For trades, use the trade history CSV.",
		);
	if (missing.length)
		throw Error(
			`Missing columns: ${quoteImportColumns(missing)}. Create the file again with the export script above.`,
		);
	const value = (row: CsvRow, name: string) =>
		row[column(name) ?? ""]?.trim() ?? "";
	return rows.map((row, index) => {
		const issues: ParsedImportRow<ImportedAdjustment>["issues"] = [];
		const occurredAt = importUtcDate(value(row, "Adjustment date"));
		const amount = importAmount(value(row, "Adjustment"));
		if (!occurredAt)
			issues.push({
				column: "Adjustment date",
				message: IMPORT_DATE_ISSUE,
			});
		if (amount === null || amount === "0")
			issues.push({
				column: "Adjustment",
				message: "Enter a signed nonzero decimal amount.",
			});
		const symbol = value(row, "Symbol"),
			type = value(row, "Type"),
			positionId = value(row, "Position ID"),
			reference = value(row, REFERENCE_COLUMN),
			brokerRecordId = value(row, BROKER_RECORD_COLUMN),
			brokerName = value(row, BROKER_NAME_COLUMN);
		const noteParts = [
			symbol,
			type,
			positionId ? `Position ${positionId}` : "",
		].filter(Boolean);
		const adjustment = {
			symbol,
			type,
			positionId,
			lots: value(row, "Lots"),
			exDate: value(row, "Ex-date"),
			adjustmentDay: value(row, "Adjustment day"),
			occurredAt: occurredAt ?? "",
			dividendRate: value(row, "Dividend rate"),
			amount: Number(amount),
			amountDecimal: amount ?? "0",
			note: [
				...noteParts,
				originOf(brokerRecordId, brokerName, reference),
			].join(" · "),
			...(reference && { reference }),
			...(brokerRecordId && { brokerRecordId }),
			...(brokerName && { brokerName }),
		};
		return {
			rowNumber: index + 2,
			source: row,
			issues,
			value: issues.length ? null : adjustment,
		};
	});
}
export function parseAdjustmentCsv(csv: string): {
	adjustments: ImportedAdjustment[];
	skipped: number;
	rows: ParsedImportRow<ImportedAdjustment>[];
} {
	const parsed = Papa.parse<CsvRow>(csv, {
		header: true,
		skipEmptyLines: "greedy",
	});
	if (parsed.errors.length)
		throw Error(
			`The adjustment CSV could not be read: ${parsed.errors[0].message}`,
		);
	const rows = parseAdjustmentRows(parsed.data, parsed.meta.fields ?? []);
	const adjustments = rows.flatMap((row) => (row.value ? [row.value] : []));
	return { adjustments, skipped: rows.length - adjustments.length, rows };
}
