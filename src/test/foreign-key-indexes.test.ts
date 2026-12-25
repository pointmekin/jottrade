import { is, isNull } from "drizzle-orm";
import {
	type AnyPgColumn,
	getTableConfig,
	index,
	integer,
	PgDialect,
	PgTable,
	pgTable,
} from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";

const dialect = new PgDialect();
const tables = Object.values(schema).flatMap((value) =>
	is(value, PgTable) ? [value as PgTable] : [],
);

// One action deletes many rows of these tables, and PostgreSQL runs each
// foreign key check one time for each deleted row.
const bulkDeleted = new Set<PgTable>([
	schema.trades,
	schema.cashFlows,
	schema.importBatches,
]);

// The check asks for `column = $1`, so it can use a partial index only when
// the predicate is `column IS NOT NULL`.
function leadingIndexedColumns(table: PgTable) {
	const config = getTableConfig(table);
	const indexed = config.indexes.flatMap(({ config: { columns, where } }) => {
		const column = columns[0] as AnyPgColumn;
		const isUsable =
			!where ||
			dialect.sqlToQuery(where).sql ===
				`"${config.name}"."${column.name}" IS NOT NULL`;
		return isUsable ? [column.name] : [];
	});
	const primary = config.primaryKeys.map((key) => key.columns[0].name);
	const own = config.columns
		.filter((column) => column.primary || column.isUnique)
		.map((column) => column.name);
	return new Set([...indexed, ...primary, ...own]);
}

const checkedKeys = tables.flatMap((table) => {
	const { name, foreignKeys } = getTableConfig(table);
	return foreignKeys
		.map((key) => key.reference())
		.filter((reference) => bulkDeleted.has(reference.foreignTable as PgTable))
		.map(({ columns }) => ({ table, name, column: columns[0].name }));
});

describe("foreign keys to rows that one action deletes in bulk", () => {
	it("include the self reference of trades", () => {
		expect(checkedKeys.map((key) => `${key.name}.${key.column}`)).toContain(
			"trades.grouped_into_id",
		);
	});

	it.each(checkedKeys)("$name.$column has an index", ({ table, column }) => {
		expect(leadingIndexedColumns(table)).toContain(column);
	});
});

it("finds the identities of each undone row without a scan of the account", () => {
	expect(leadingIndexedColumns(schema.importIdentities)).toContain(
		"recorded_record_id",
	);
});

describe("the index check", () => {
	const columns = () => ({
		first: integer("first"),
		second: integer("second"),
	});

	it("rejects a column with no index and a column that is not first", () => {
		const table = pgTable("fixture", columns(), (t) => [
			index("fixture_index").on(t.first, t.second),
		]);

		expect([...leadingIndexedColumns(table)]).toEqual(["first"]);
	});

	it("rejects a partial index that the foreign key check cannot use", () => {
		const table = pgTable("fixture", columns(), (t) => [
			index("fixture_index").on(t.first).where(isNull(t.second)),
		]);

		expect([...leadingIndexedColumns(table)]).toEqual([]);
	});
});
