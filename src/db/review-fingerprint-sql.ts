import { type AnyColumn, getTableColumns, type SQL, sql } from "drizzle-orm";
import {
	EXECUTION_FINGERPRINT_VERSION,
	EXECUTION_KEYS,
	PNL_KEYS,
	RISK_KEYS,
} from "@/lib/review-execution-fingerprint";
import { trades } from "./schema";

const text = (value: string) => sql.raw(`'${value}'`);
const JSON_NUMBER_TEXT = text('^"-?[0-9]+([.][0-9]+)?"$');

/** A JSON object with its keys in this order and no spaces, as `JSON.stringify` writes it. */
function jsonObject(keys: string[], jsonOf: (key: string) => SQL) {
	const members = keys.map((key, index) => {
		const separator = index ? "," : "";
		const name = text(`${separator}"${key}":`);
		return sql`${name} || coalesce(${jsonOf(key)}, 'null')`;
	});
	const body = sql.join(members, sql` || `);
	return sql`'{' || ${body} || '}'`;
}

/** One number has one text, so "1.50" is "1.5". A nested value is null. The same rules as `canonicalReviewValue`. */
const canonicalJson = (json: SQL) =>
	sql`case when ${json} ~ ${JSON_NUMBER_TEXT} then '"' || trim_scale(btrim(${json}, '"')::numeric)::text || '"' when left(${json}, 1) in ('{', '[') then null else ${json} end`;

function columnJson(column: AnyColumn) {
	switch (column.getSQLType()) {
		case "numeric":
			return sql`'"' || trim_scale(${column})::text || '"'`;
		case "timestamp":
			return sql`'"' || to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '"'`;
		default:
			return canonicalJson(sql`to_json(${column})::text`);
	}
}

// `jsonb_to_record` stops the query on a value that is not an object.
function snapshotJson(snapshot: AnyColumn, keys: string[]) {
	const json = jsonObject(keys, (key) =>
		canonicalJson(sql`s.${sql.identifier(key)}::text`),
	);
	const fields = sql.join(
		keys.map((key) => sql`${sql.identifier(key)} jsonb`),
		sql`, `,
	);
	return sql`case when jsonb_typeof(${snapshot}) = 'object' then (select ${json} from jsonb_to_record(${snapshot}) as s(${fields})) else 'null' end`;
}

const columns: Record<string, AnyColumn> = getTableColumns(trades);

const execution = jsonObject(EXECUTION_KEYS, (key) => columnJson(columns[key]));
const risk = snapshotJson(trades.initialRiskSnapshot, RISK_KEYS);
const pnlContext = snapshotJson(trades.pnlCalculationSnapshot, PNL_KEYS);
const prefix = text(`${EXECUTION_FINGERPRINT_VERSION}:`);

/**
 * `currentExecutionFingerprint` of a trade without its fills, computed in the
 * database, so a check of every reviewed trade does not read the trades.
 */
export const executionFingerprintSql = sql<string>`${prefix} || encode(sha256(convert_to('{"execution":' || ${execution} || ',"risk":' || ${risk} || ',"pnlContext":' || ${pnlContext} || '}', 'UTF8')), 'hex')`;
