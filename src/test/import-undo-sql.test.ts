import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import { importUndoSql } from "@/db/import-undo-sql";

// A join with the rows of the batch here compares each row with all others:
// an undo of 1,000 rows then made 1,000,000 comparisons.
it("finds the import identities from the changed rows only", () => {
	const { sql } = new PgDialect().sqlToQuery(
		importUndoSql("user", 1, "batch", 0),
	);

	expect(sql).toContain(
		"UPDATE import_identities a SET state=c.state FROM changed c WHERE",
	);
});
