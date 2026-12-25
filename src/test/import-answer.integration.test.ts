import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ImportKind } from "@/lib/import-batch";
import { checkTarget } from "../../scripts/db/target";
import { tradeHeaders } from "./import-sql-fixture";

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

const FEW_ROWS = 2;
const MANY_ROWS = 60;
// The counts and the money totals of a larger file have a few more digits.
const DIGITS_BYTES = 100;

const sizeOf = (value: unknown) => JSON.stringify(value).length;
const csv = (rows: number) =>
	[
		tradeHeaders,
		...Array.from(
			{ length: rows },
			(_, index) =>
				`${5000 + index},EURUSD,buy,0.10,2026-09-01 08:${String(index).padStart(2, "0")}:00,2026-09-01 10:00:00,1.1000,1.1050,50.00,-0.70,2.00`,
		),
	].join("\n");

describe.skipIf(!verifyUrl)("the answer of an import and its undo", () => {
	let imports: typeof import("@/server/importActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	const users: string[] = [];
	const query = vi.spyOn(Pool.prototype, "query");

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
		imports = await import("@/server/importActions");
	});
	afterAll(async () => {
		query.mockRestore();
		if (users.length)
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
	});

	async function newUser() {
		const id = `import-answer-${randomUUID()}`;
		await db.insert(schema.user).values({
			id,
			name: "Import Fixture",
			email: `${id}@jottrade.test`,
			emailVerified: false,
		});
		users.push(id);
		session.userId = id;
		return id;
	}
	async function stage(rows: number) {
		const [portfolio] = await db
			.insert(schema.portfolios)
			.values({ userId: session.userId, name: "Import", currency: "USD" })
			.returning();
		return imports.stageImport({
			data: {
				portfolioId: portfolio.id,
				kind: ImportKind.Trades,
				fileName: "synthetic.csv",
				sourceCurrency: "USD",
				csv: csv(rows),
			},
		});
	}
	const commit = (batch: { id: string; revision: number }) =>
		imports.commitImport({
			data: { batchId: batch.id, revision: batch.revision, decisions: [] },
		});
	const undo = (batch: { id: string }) =>
		imports.undoImportBatch({ data: { batchId: batch.id } });
	async function headOf(batch: { id: string }) {
		const { rows, outcomes, ...head } = await imports.getImportBatch({
			data: { batchId: batch.id },
		});
		return { head, rows, outcomes };
	}
	const tradeCount = () =>
		db.$count(schema.trades, orm.eq(schema.trades.userId, session.userId));
	/** Runs the call, and measures its answer and the largest database read outside the write. */
	async function measure(call: () => Promise<unknown>) {
		query.mockClear();
		const answer = await call();
		const reads = await Promise.all(
			query.mock.results.map(async ({ value }) => sizeOf((await value).rows)),
		);
		return { answer: sizeOf(answer), reads };
	}

	it("does not grow with the number of rows", async () => {
		await newUser();
		const few = await stage(FEW_ROWS);
		const many = await stage(MANY_ROWS);
		for (const call of [commit, undo]) {
			const small = await measure(() => call(few));
			const large = await measure(() => call(many));
			expect(large.answer - small.answer).toBeLessThan(DIGITS_BYTES);
			// The last read makes the answer. The first read of a commit needs the rows.
			expect(large.reads.at(-1)).toBeLessThan(
				(small.reads.at(-1) ?? 0) + DIGITS_BYTES,
			);
		}
	});

	it("answers with the saved batch, and the records stay available", async () => {
		await newUser();
		const staged = await stage(FEW_ROWS);
		const applied = await commit(staged);
		const saved = await headOf(staged);
		expect(applied).toEqual(saved.head);
		expect(applied).toMatchObject({
			state: "applied",
			summary: { rows: FEW_ROWS, reconciled: true },
		});
		expect(saved.rows).toHaveLength(FEW_ROWS);
		expect(saved.outcomes.map((item) => item.undoState)).toEqual(
			Array(FEW_ROWS).fill("pending"),
		);

		const undone = await undo(staged);
		const after = await headOf(staged);
		expect(undone).toEqual(after.head);
		expect(undone.state).toBe("undone");
		expect(after.outcomes.map((item) => item.undoState)).toEqual(
			Array(FEW_ROWS).fill("undone"),
		);
	});

	it("gives the same answer again when the first answer was lost", async () => {
		await newUser();
		const staged = await stage(FEW_ROWS);
		const applied = await commit(staged);
		expect(await commit(staged)).toEqual(applied);
		expect(await tradeCount()).toBe(FEW_ROWS);

		const undone = await undo(staged);
		expect(await undo(staged)).toEqual(undone);
		expect(await tradeCount()).toBe(0);
	});

	it("fills in the stop and the target, also of trades that are already recorded", async () => {
		await newUser();
		const [portfolio] = await db
			.insert(schema.portfolios)
			.values({ userId: session.userId, name: "Import", currency: "USD" })
			.returning();
		const importFile = async (stop: string, target: string) => {
			const batch = await imports.stageImport({
				data: {
					portfolioId: portfolio.id,
					kind: ImportKind.Trades,
					fileName: "levels.csv",
					sourceCurrency: "USD",
					csv: [
						`${tradeHeaders},stop_loss,take_profit`,
						`77,EURUSD,buy,0.10,2026-09-01 08:00:00,2026-09-01 10:00:00,1.1000,1.1050,50.00,0,0,${stop},${target}`,
						`77,EURUSD,buy,0.10,2026-09-01 08:00:00,2026-09-01 11:00:00,1.1000,1.1060,60.00,0,0,${stop},${target}`,
					].join("\n"),
				},
			});
			await commit(batch);
			return batch;
		};
		const levels = async () =>
			(
				await db
					.select()
					.from(schema.trades)
					.where(orm.eq(schema.trades.userId, session.userId))
					.orderBy(schema.trades.id)
			).map((trade) => [
				Number(trade.managementStopPrice),
				Number(trade.targetPrice),
			]);
		await importFile("", "");
		expect(await levels()).toEqual([
			[0, 0],
			[0, 0],
		]);
		const legs = await db
			.select({ id: schema.trades.id })
			.from(schema.trades)
			.where(orm.eq(schema.trades.userId, session.userId));
		const { groupBrokerRows } = await import("@/db/position-groups");
		await groupBrokerRows(
			session.userId,
			portfolio.id,
			legs.map((leg) => leg.id),
		);
		await importFile("1.0950", "1.1100");
		const filled = [
			[1.095, 1.11],
			[1.095, 1.11],
			[1.095, 1.11],
		];
		expect(await levels()).toEqual(filled);
		// The prices that a trade has stay.
		await importFile("1.0900", "1.1200");
		expect(await levels()).toEqual(filled);
	});

	it("can undo an import that had stops and targets", async () => {
		await newUser();
		const [portfolio] = await db
			.insert(schema.portfolios)
			.values({ userId: session.userId, name: "Import", currency: "USD" })
			.returning();
		const batch = await imports.stageImport({
			data: {
				portfolioId: portfolio.id,
				kind: ImportKind.Trades,
				fileName: "levels.csv",
				sourceCurrency: "USD",
				csv: `${tradeHeaders},stop_loss,take_profit\n77,EURUSD,buy,0.10,2026-09-01 08:00:00,2026-09-01 10:00:00,1.1000,1.1050,50.00,0,0,1.0950,1.1100`,
			},
		});
		await commit(batch);
		expect(await tradeCount()).toBe(1);
		await undo(batch);
		expect(await tradeCount()).toBe(0);
	});

	it("applies once when two commits run together", async () => {
		await newUser();
		const staged = await stage(FEW_ROWS);
		const [first, second] = await Promise.all([commit(staged), commit(staged)]);
		expect(second).toEqual(first);
		expect(await tradeCount()).toBe(FEW_ROWS);
	});

	it("refuses the batch of another user", async () => {
		await newUser();
		const staged = await stage(FEW_ROWS);
		await newUser();
		await expect(commit(staged)).rejects.toThrow("Import batch not found.");
		await expect(undo(staged)).rejects.toThrow("Import batch not found.");
	});
});
