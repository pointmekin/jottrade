import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ImportKind, type ImportReceipt } from "@/lib/import-batch";
import { TradeSide } from "@/lib/trade";
import { tradeHeaders } from "./import-sql-fixture";
import { type BinFixture, openBinFixture } from "./trade-bin-fixture";

// Runs in `npm run verify` on the seeded database.
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const CSV = [
	tradeHeaders,
	"7001,EURUSD,buy,0.10,2026-09-01 08:00:00,2026-09-01 10:00:00,1.10000,1.09999,-0.10,0,0",
	"7002,EURUSD,sell,0.10,2026-09-01 09:00:00,2026-09-01 11:00:00,1.10000,1.10001,-0.10,0,0",
].join("\n");

describe.skipIf(!process.env.VERIFY_DATABASE_URL)(
	"the undo of an Exness import with losses that round to zero percent",
	() => {
		let fixture: BinFixture;
		let imports: typeof import("@/server/importActions");
		let portfolioId: number;

		beforeAll(async () => {
			fixture = await openBinFixture(session);
			imports = await import("@/server/importActions");
		});
		afterAll(() => fixture.close());

		const readTrades = () => {
			const { db, schema, orm } = fixture;
			return db
				.select()
				.from(schema.trades)
				.where(orm.eq(schema.trades.userId, session.userId))
				.orderBy(schema.trades.entryDate);
		};
		const stage = () =>
			imports.stageImport({
				data: {
					portfolioId,
					kind: ImportKind.Trades,
					fileName: "exness.csv",
					sourceCurrency: "USD",
					csv: CSV,
				},
			});
		const commit = ({ id, revision }: ImportReceipt) =>
			imports.commitImport({ data: { batchId: id, revision, decisions: [] } });
		const importFile = async () => {
			await fixture.newUser();
			portfolioId = await fixture.newAccount();
			const batch = await stage();
			await commit(batch);
			return batch.id;
		};
		const recordedReturns = async (batchId: string) => {
			const { outcomes } = await imports.getImportBatch({ data: { batchId } });
			return outcomes.map(
				({ after }) => after?.kind === ImportKind.Trades && after.returnPercent,
			);
		};
		/** Makes the record that an import wrote before `returnOf` wrote 0.00. */
		const makeOldRecord = async (batchId: string) => {
			const { db, schema, orm } = fixture;
			const { outcomes } = schema.importBatches;
			await db
				.update(schema.importBatches)
				.set({
					outcomes: orm.sql`(SELECT jsonb_agg(jsonb_set(p, '{after,returnPercent}', '"-0.00"')) FROM jsonb_array_elements(${outcomes}) p)`,
				})
				.where(orm.eq(schema.importBatches.id, batchId));
			expect(await recordedReturns(batchId)).toEqual(["-0.00", "-0.00"]);
		};
		const undoReasons = async (batchId: string) =>
			(await imports.getImportUndoPreview({ data: { batchId } })).map(
				({ reason }) => reason,
			);
		const undo = (batchId: string) =>
			imports.undoImportBatch({ data: { batchId } });

		it("undoes a long and a short, and adds nothing for the same file", async () => {
			const batchId = await importFile();
			const trades = await readTrades();
			expect(
				trades.map(({ side, returnPercent }) => [side, returnPercent]),
			).toEqual([
				[TradeSide.Long, "0.00"],
				[TradeSide.Short, "0.00"],
			]);
			const again = await stage();
			expect(again.rows.map(({ action }) => action)).toEqual([
				"duplicate",
				"duplicate",
			]);
			await commit(again);
			expect(await readTrades()).toEqual(trades);

			expect(await recordedReturns(batchId)).toEqual(["0.00", "0.00"]);
			expect(await undoReasons(batchId)).toEqual([null, null]);
			expect(await undo(batchId)).toMatchObject({ state: "undone" });
			expect(await readTrades()).toEqual([]);
		});

		it("undoes an import that recorded -0.00", async () => {
			const batchId = await importFile();
			await makeOldRecord(batchId);
			expect(await undoReasons(batchId)).toEqual([null, null]);
			expect(await undo(batchId)).toMatchObject({ state: "undone" });
			expect(await readTrades()).toEqual([]);
		});

		it("keeps an edited trade of an import that recorded -0.00", async () => {
			const batchId = await importFile();
			await makeOldRecord(batchId);
			const [long, short] = await readTrades();
			const { db, schema, orm } = fixture;
			const change = (
				id: number,
				values: Partial<typeof schema.trades.$inferInsert>,
			) =>
				db
					.update(schema.trades)
					.set(values)
					.where(orm.eq(schema.trades.id, id));
			// Each edit in the app adds 1 to the revision.
			await change(long.id, { editRevision: long.editRevision + 1 });
			await change(short.id, { returnPercent: "-0.01" });

			expect(await undoReasons(batchId)).toEqual([
				"Trade changed after this import.",
				"Broker fields no longer match the import snapshot.",
			]);
			expect(await undo(batchId)).toMatchObject({ state: "partially-undone" });
			const kept = await readTrades();
			expect(kept.map(({ id }) => id)).toEqual([long.id, short.id]);
		});
	},
);
