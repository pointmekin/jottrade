import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type SourceFile = { path: string; source: string };
type Rule = {
	read: RegExp;
	guard: RegExp;
	/** The number of reads of a file that the rule does not cover, and the reason. */
	allowed: Record<string, [count: number, reason: string]>;
	/** The words that end the part of the source which belongs to one read. */
	next: RegExp;
};

const LIST_GUARDS =
	"positionRow|(?:trade|list)Conditions\\(|listOf\\(|inAccounts\\(|isInCalendar\\(";
const BUILT_USE =
	"\\.(?:from|update|delete|\\$count|(?:inner|left)Join)\\(\\s*trades\\b";
const RAW_USE =
	"\\b(?:FROM|JOIN|UPDATE)\\s+(?:trades|\\$\\{trades\\})(?![\\w.])";
const TRADES_USE = `${BUILT_USE}|${RAW_USE}`;
const DECLARATION = /\n(?:export |async |function |const )/g;

/** A list or a statistic must skip legs with `positionRow`. */
const LEGS: Rule = {
	read: /\.from\(\s*trades\s*\)/g,
	guard: new RegExp(
		`${LIST_GUARDS}|isNull\\(trades\\.groupedIntoId\\)|ownedTrade(?:OrDeleted)?\\(|(?:eq|inArray)\\(trades\\.(?:id|clientDraftId),`,
	),
	next: /\.from\(|;/,
	allowed: {
		"src/broker/opening-risk.ts": [1, "Import targets, read by ID."],
		"src/db/broker-deals.ts": [
			2,
			"A leg keeps the entry of its broker position.",
		],
		"src/db/import-records.ts": [1, "Import matching compares the leg rows."],
		"src/db/journal-archive.ts": [1, "The archive exports every row."],
		"src/db/sample-account.ts": [
			1,
			"The removal of the sample also deletes the pictures of a trade in the bin.",
		],
		"src/db/trade-bin.ts": [1, "A leg cannot be in the bin."],
		"src/db/trade-candles.ts": [
			1,
			"A grouped position is drawn from its leg rows.",
		],
		"src/db/trade-removal.ts": [1, "A leg cannot be in the bin."],
		"src/server/onboardingActions.ts": [1, "Checks only that a trade exists."],
	},
};

/**
 * Each use of `trades` must say what it does with a deleted trade, also a read by ID.
 * `positionRow`, `liveTrade` and `ownedTrade` leave it out.
 */
const DELETED: Rule = {
	read: new RegExp(TRADES_USE, "g"),
	guard: new RegExp(
		`${LIST_GUARDS}|inOwnedAccounts\\(|liveTrade|ownedTrade(?:OrDeleted)?\\(|isRestorable|isExpired|deleted_at|deletedAt`,
	),
	next: new RegExp(`${TRADES_USE}|;`),
	allowed: {
		"src/db/account-currency.ts": [
			4,
			"A restore must find each amount in the currency of the account.",
		],
		"src/db/broker-deals.ts": [
			2,
			"A sync must know the position of a deleted trade, or it adds the trade again.",
		],
		"src/db/import-records.ts": [
			1,
			"The preview says that a trade is in the bin.",
		],
		"src/db/import-write-sql.ts": [
			1,
			"Reads the targets that the gate accepted. The gate leaves the bin out.",
		],
		"src/db/position-groups.ts": [1, "A leg cannot be in the bin."],
		"src/db/sample-account.ts": [
			1,
			"The removal of the sample also deletes the pictures of a trade in the bin.",
		],
		"src/db/sample-rows.ts": [
			2,
			"A trade in the bin can come back, so its strategy and its tags must stay.",
		],
		"src/db/trade-bin.ts": [1, "A leg cannot be in the bin."],
		"src/db/trade-bulk-edit.ts": [
			4,
			"Writes only the rows of `owned`, which leaves the bin out.",
		],
		"src/server/strategyActions.ts": [
			1,
			"Locks the trades of a strategy. The count after it leaves the bin out.",
		],
	},
};

function scopeOf(source: string, index: number, next: RegExp) {
	const start = Math.max(
		0,
		...[...source.slice(0, index).matchAll(DECLARATION)].map((m) => m.index),
	);
	const length = source.slice(index + 1).search(next);
	return source.slice(start, length < 0 ? undefined : index + 1 + length);
}

function unguardedReads(files: SourceFile[], rule: Rule) {
	return files.flatMap((file) => {
		const lines = [...file.source.matchAll(rule.read)]
			.filter(
				(match) =>
					!rule.guard.test(scopeOf(file.source, match.index, rule.next)),
			)
			.map((match) => file.source.slice(0, match.index).split("\n").length);
		const [allowed] = rule.allowed[file.path] ?? [0];
		return lines.length === allowed
			? []
			: lines.map((line) => `${file.path}:${line}`);
	});
}

const readSources = (dir: string) =>
	readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
		.map((entry) => join(entry.parentPath, entry.name))
		.map((path) => ({ path, source: readFileSync(path, "utf8") }));

const fixture = (source: string) => ({ path: "src/db/fixture.ts", source });

describe("the filters of the trades table", () => {
	const files = [
		"src/server",
		"src/db",
		"src/broker",
		"src/routes",
		"src/lib",
	].flatMap(readSources);

	it("guards each read of the server against legs and deleted trades", () => {
		expect(files.map((file) => file.path)).toContain("src/server/getTrades.ts");
		expect(unguardedReads(files, LEGS)).toEqual([]);
		expect(unguardedReads(files, DELETED)).toEqual([]);
	});

	it("accepts the predicate, the filter and an owned read", () => {
		const file = fixture(`
export const a = () => db.select().from(trades).where(and(positionRow, owned));
export async function b() {
	const where = tradeConditions(userId, filter);
	return db.select().from(trades).where(where);
}
export const c = () => db.select().from(trades).where(ownedTrade(userId, id));
export const d = () => db.execute(sql\`SELECT 1 FROM trades t WHERE t.deleted_at IS NULL\`);`);

		expect(unguardedReads([file], LEGS)).toEqual([]);
		expect(unguardedReads([file], DELETED)).toEqual([]);
	});

	it("rejects a list that keeps the legs", () => {
		const file = fixture(`
export const byId = () => db.select().from(trades).where(eq(trades.id, id));
export const all = () =>
	db.select().from(trades).where(eq(trades.userId, userId));`);

		expect(unguardedReads([file], LEGS)).toEqual(["src/db/fixture.ts:4"]);
	});

	it.each([
		"db.select().from(trades).where(eq(trades.id, id))",
		"db.select().from(tags).innerJoin(trades, eq(trades.id, tags.tradeId))",
		"db.update(trades).set({ notes }).where(eq(trades.id, id))",
		"db.delete(trades).where(eq(trades.id, id))",
		"db.$count(trades, eq(trades.userId, userId))",
		"db.execute(sql`SELECT sum(net_pnl) FROM trades WHERE user_id = 1`)",
		"db.execute(sql`SELECT 1 FROM tags JOIN trades t ON t.id = tags.id`)",
	])("rejects a use that forgets deleted trades: %s", (use) => {
		const file = fixture(
			`\nexport const ok = () => db.select().from(trades).where(liveTrade);\nexport const bad = () => ${use};`,
		);

		expect(unguardedReads([file], DELETED)).toEqual(["src/db/fixture.ts:3"]);
	});
});
