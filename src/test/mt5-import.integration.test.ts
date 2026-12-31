import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { ImportKind, type ImportReceipt } from "@/lib/import-batch";
import { MT5_FORMAT } from "@/lib/mt5-format";
import { readReport } from "@/lib/mt5-report";
import { ExecutionKind } from "@/lib/position";
import { TradeStatus } from "@/lib/trade";
import { FIRST_POSITIONS, NEXT_POSITIONS, reportRows } from "./mt5-fixture";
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

describe.skipIf(!process.env.VERIFY_DATABASE_URL)(
	"a MetaTrader 5 report in the database",
	() => {
		let fixture: BinFixture;
		let imports: typeof import("@/server/importActions");
		let positions: typeof import("@/db/positions");
		let groups: typeof import("@/db/position-groups");
		let portfolioId: number;

		beforeAll(async () => {
			fixture = await openBinFixture(session);
			imports = await import("@/server/importActions");
			positions = await import("@/db/positions");
			groups = await import("@/db/position-groups");
		});
		beforeEach(async () => {
			await fixture.newUser();
			portfolioId = await fixture.newAccount();
		});
		afterAll(() => fixture.close());

		const stage = (report = FIRST_POSITIONS) => {
			const file = readReport(reportRows(report));
			if (!("report" in file)) throw Error("The report is not known.");
			return imports.stageImport({
				data: {
					portfolioId,
					kind: ImportKind.Trades,
					fileName: "ReportHistory.xlsx",
					sourceCurrency: "USD",
					csv: file.report.csv,
					matched: {
						headerRow: 1,
						format: { ...MT5_FORMAT, timeZone: "UTC" },
						name: null,
					},
				},
			});
		};
		const commit = ({ id, revision }: ImportReceipt) =>
			imports.commitImport({ data: { batchId: id, revision, decisions: [] } });
		const undo = ({ id }: ImportReceipt) =>
			imports.undoImportBatch({ data: { batchId: id } });
		const readTrades = () => {
			const { db, schema, orm } = fixture;
			return db
				.select()
				.from(schema.trades)
				.where(orm.eq(schema.trades.userId, session.userId))
				.orderBy(schema.trades.brokerTicket);
		};
		const readFills = () => {
			const { db, schema, orm } = fixture;
			const { tradeExecutions } = schema;
			return db
				.select({
					tradeId: tradeExecutions.tradeId,
					kind: tradeExecutions.kind,
					quantity: tradeExecutions.quantity,
					realizedPnl: tradeExecutions.realizedPnl,
				})
				.from(tradeExecutions)
				.where(orm.eq(tradeExecutions.userId, session.userId))
				.orderBy(tradeExecutions.sequence);
		};
		const gold = async () => {
			const trade = (await readTrades()).find(
				({ brokerTicket }) => brokerTicket === "50000002",
			);
			if (!trade) throw Error("The position is not there.");
			return trade;
		};

		it("records the part that is closed, closes the position with the next report, and opens it again after an undo", async () => {
			const applied = await commit(await stage());
			expect(applied.summary).toMatchObject({
				reconciled: true,
				actualMutations: 5,
			});
			expect(Number(applied.summary.accountDelta)).toBe(20.75);
			const open = await gold();
			expect(open).toMatchObject({
				status: TradeStatus.Open,
				executionCount: 2,
				netPnl: null,
			});
			const fills = await readFills();
			expect(fills).toEqual([
				expect.objectContaining({
					tradeId: open.id,
					kind: ExecutionKind.Entry,
					quantity: "0.04",
				}),
				expect.objectContaining({
					kind: ExecutionKind.Exit,
					quantity: "0.01",
					realizedPnl: "11.45",
				}),
			]);

			const next = await stage(NEXT_POSITIONS);
			const closed = await commit(next);
			expect(Number(closed.summary.accountBefore)).toBe(20.75);
			// Gold goes from 11.45 to 71.05, and USDJPY closes with 332.12.
			expect(Number(closed.summary.accountDelta)).toBeCloseTo(391.72);
			expect(await readTrades()).toHaveLength(5);
			expect(await gold()).toMatchObject({
				id: open.id,
				status: TradeStatus.Closed,
				executionCount: 0,
				netPnl: "71.05",
			});
			expect(await readFills()).toEqual([]);

			await undo(next);
			expect(await gold()).toMatchObject({
				id: open.id,
				status: TradeStatus.Open,
				executionCount: 2,
				exitDate: null,
			});
			expect(await readFills()).toEqual(fills);

			const again = await commit(await stage(NEXT_POSITIONS));
			expect(Number(again.summary.accountDelta)).toBeCloseTo(391.72);
			expect(await readTrades()).toHaveLength(5);
		});

		it("adds nothing the second time, and an undo removes the trades and their fills", async () => {
			const first = await stage();
			await commit(first);
			const before = await readTrades();
			const second = await stage();
			expect(second.summary.counts).toEqual({ duplicate: 5 });
			await commit(second);
			expect(await readTrades()).toEqual(before);
			await undo(first);
			expect(await readTrades()).toEqual([]);
			expect(await readFills()).toEqual([]);
			expect((await stage()).summary.counts).toEqual({ reimport: 5 });
			await commit(await stage());
			expect(await readFills()).toHaveLength(2);
		});

		it("does not offer to group two positions that only look the same", async () => {
			await commit(await stage());
			expect(
				await groups.loadGroupSuggestions(session.userId, portfolioId),
			).toEqual([]);
		});

		it("shows the result of the platform for the part, and refuses a fill by hand", async () => {
			await commit(await stage());
			const { id, editRevision } = await gold();
			const { fills } = await positions.loadPosition(session.userId, id);
			expect(fills.at(-1)?.brokerRealizedPnl).toBe("11.45");
			await expect(
				positions.loadPositionForWrite(session.userId, id, editRevision),
			).rejects.toThrow("Broker rows cannot get manual fills");
		});
	},
);
