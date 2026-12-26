import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
	ImportAction,
	type ImportDecision,
	ImportKind,
	type ImportReceipt,
} from "@/lib/import-batch";
import { previewStatement } from "@/lib/statement-preview";
import { checkTarget } from "../../scripts/db/target";
import { tradeHeaders } from "./import-sql-fixture";
import { readStatement } from "./statement-fixture";

// Runs in `npm run verify` on the seeded database, as broker-sync.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const statement = readStatement();
const BALANCE = 2196.97;
const ALL_RECORDS = 5;

/** The second trade closed in two parts. The CSV has a row for each, and longer prices. */
const PARTIAL_CSV = [
	tradeHeaders,
	"500001,EURUSD,buy,0.10,2026-09-01 08:00:00,2026-09-01 10:00:00,1.1000000001,1.105,12.40,-0.70,-0.10",
	"500002,XAUUSD,sell,0.05,2026-09-02 08:00:00,2026-09-02 11:00:00,2500,2440,300.004,0,0",
	"500002,XAUUSD,sell,0.15,2026-09-02 08:00:00,2026-09-02 12:00:00,2500,2438.275,934.496,0,0",
].join("\n");
/** The export script has one row for each position that got the dividend. */
const ADJUSTMENT_CSV = [
	"Symbol,Type,Adjustment date,Adjustment",
	"US500,buy,2026-09-02 21:00:00,0.39360",
	"US500,buy,2026-09-02 21:00:00,0.47888",
].join("\n");

describe.skipIf(!verifyUrl)("the import of an Exness statement", () => {
	let imports: typeof import("@/server/importActions");
	let statements: typeof import("@/server/statementActions");
	let balances: typeof import("@/db/account-balances");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	const users: string[] = [];

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error(
				"These tests need a disposable jottrade_test_* database.",
			);
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		balances = await import("@/db/account-balances");
		imports = await import("@/server/importActions");
		statements = await import("@/server/statementActions");
	});
	afterAll(async () => {
		if (users.length)
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
	});

	async function newAccount(currency = "USD") {
		const id = `statement-${randomUUID()}`;
		await db.insert(schema.user).values({
			id,
			name: "Statement Fixture",
			email: `${id}@jottrade.test`,
			emailVerified: false,
		});
		users.push(id);
		session.userId = id;
		const [portfolio] = await db
			.insert(schema.portfolios)
			.values({ userId: id, name: "Exness", currency })
			.returning();
		return portfolio.id;
	}
	const stage = (portfolioId: number, source = statement) =>
		statements.stageStatement({
			data: { portfolioId, fileName: "statement.pdf", statement: source },
		});
	const commit = (
		batch: Pick<ImportReceipt, "id" | "revision">,
		decisions: ImportDecision[] = [],
	) =>
		imports.commitImport({
			data: { batchId: batch.id, revision: batch.revision, decisions },
		});
	async function importStatement(portfolioId: number) {
		const { batch } = await stage(portfolioId);
		await commit(batch);
		return batch;
	}
	async function importCsv(portfolioId: number, kind: ImportKind, csv: string) {
		const batch = await imports.stageImport({
			data: {
				portfolioId,
				kind,
				fileName: "old.csv",
				sourceCurrency: "USD",
				csv,
			},
		});
		await commit(batch);
	}
	const balanceOf = async (portfolioId: number) =>
		(await balances.loadAccountBalances(session.userId)).get(portfolioId) ?? 0;
	const actionsOf = (batch: ImportReceipt) =>
		batch.rows.map(({ action }) => action);
	const countRecords = async () =>
		(await db.$count(
			schema.trades,
			orm.eq(schema.trades.userId, session.userId),
		)) +
		(await db.$count(
			schema.cashFlows,
			orm.eq(schema.cashFlows.userId, session.userId),
		));

	it("fills an empty account up to the balance at Exness", async () => {
		const account = await newAccount();
		const { batch, balanceBefore } = await stage(account);
		const preview = previewStatement(
			batch,
			statement,
			balanceBefore,
			new Set(),
		);
		expect(preview).toMatchObject({
			balanceAfter: BALANCE,
			difference: 0,
			changes: ALL_RECORDS,
		});
		expect(preview.groups.map(({ fresh }) => fresh)).toEqual([2, 2, 1]);
		await commit(batch);
		expect(await balanceOf(account)).toBeCloseTo(BALANCE, 2);
		const [trade] = await db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.userId, session.userId));
		expect(Number(trade.managementStopPrice)).toBeCloseTo(1.09, 6);
	});

	it("adds nothing the second time, also from a longer statement", async () => {
		const account = await newAccount();
		await importStatement(account);
		const again = await stage(account, { ...statement, to: "2026-12-31" });
		expect(new Set(actionsOf(again.batch))).toEqual(
			new Set([ImportAction.Duplicate]),
		);
		await commit(again.batch);
		expect(await countRecords()).toBe(ALL_RECORDS);
	});

	it("undoes trades and entries together, and can bring them back", async () => {
		const account = await newAccount();
		const { id } = await importStatement(account);
		await imports.undoImportBatch({ data: { batchId: id } });
		expect(await countRecords()).toBe(0);
		expect(await balanceOf(account)).toBe(0);
		const again = await importStatement(account);
		expect(new Set(actionsOf(again))).toEqual(new Set([ImportAction.Reimport]));
		expect(await balanceOf(account)).toBeCloseTo(BALANCE, 2);
	});

	it("knows the trades and the dividends of the old CSV files", async () => {
		const account = await newAccount();
		await importCsv(account, ImportKind.Trades, PARTIAL_CSV);
		await importCsv(account, ImportKind.Adjustments, ADJUSTMENT_CSV);
		const { batch } = await stage(account);
		expect(actionsOf(batch)).toEqual([
			ImportAction.Duplicate,
			ImportAction.Duplicate,
			ImportAction.Insert,
			ImportAction.Duplicate,
			ImportAction.Insert,
		]);
		await commit(batch);
		expect(await balanceOf(account)).toBeCloseTo(BALANCE, 1);
	});

	it("does not bring back a trade that the trader deleted, unless asked", async () => {
		const account = await newAccount();
		await importStatement(account);
		await db
			.delete(schema.trades)
			.where(
				orm.and(
					orm.eq(schema.trades.userId, session.userId),
					orm.eq(schema.trades.brokerTicket, "500001"),
				),
			);
		const { batch, balanceBefore } = await stage(account);
		expect(actionsOf(batch)[0]).toBe(ImportAction.Exclude);
		const skipped = previewStatement(
			batch,
			statement,
			balanceBefore,
			new Set(),
		);
		expect(skipped).toMatchObject({ changes: 0, difference: -11.6 });
		const asked = previewStatement(
			batch,
			statement,
			balanceBefore,
			new Set([batch.rows[0].rowNumber]),
		);
		expect(asked).toMatchObject({ changes: 1, difference: 0 });
		await commit(batch, asked.decisions);
		expect(await countRecords()).toBe(ALL_RECORDS);
	});

	it("asks about a deposit that the trader added by hand", async () => {
		const account = await newAccount();
		await db.insert(schema.cashFlows).values({
			userId: session.userId,
			portfolioId: account,
			amount: "1000",
			kind: "DEPOSIT",
			occurredAt: new Date("2026-09-01T00:00:00Z"),
		});
		const { batch, balanceBefore } = await stage(account);
		const preview = previewStatement(
			batch,
			statement,
			balanceBefore,
			new Set(),
		);
		expect(preview.choices).toHaveLength(1);
		expect(preview.difference).toBe(0);
		await commit(batch, preview.decisions);
		expect(await balanceOf(account)).toBeCloseTo(BALANCE, 2);
	});

	it("refuses an account in another currency, and the account of another user", async () => {
		const other = await newAccount();
		const account = await newAccount("EUR");
		await expect(stage(account)).rejects.toThrow(
			"This statement is in USD, and Exness is in EUR.",
		);
		await expect(stage(other)).rejects.toThrow();
	});
});
