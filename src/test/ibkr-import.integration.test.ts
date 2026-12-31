import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { readIbkrFile } from "@/lib/ibkr-file";
import { IBKR_FORMAT } from "@/lib/ibkr-format";
import {
	ImportAction,
	type ImportDecision,
	ImportKind,
	type ImportReceipt,
} from "@/lib/import-batch";
import { ExecutionKind } from "@/lib/position";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { FIRST_FILLS, flexQuery, NEXT_FILLS } from "./ibkr-fixture";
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
	"a Flex Query of Interactive Brokers in the database",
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

		const stage = (fills = FIRST_FILLS) => {
			const file = readIbkrFile(flexQuery(fills));
			if (!file || !("fills" in file)) throw Error("The file is not known.");
			return imports.stageImport({
				data: {
					portfolioId,
					kind: ImportKind.Trades,
					fileName: "flex.csv",
					sourceCurrency: "USD",
					csv: file.fills.csv,
					matched: {
						headerRow: 1,
						format: IBKR_FORMAT,
						name: null,
					},
				},
			});
		};
		const commit = (
			{ id, revision }: ImportReceipt,
			decisions: ImportDecision[] = [],
		) => imports.commitImport({ data: { batchId: id, revision, decisions } });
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
		const tradeOf = async (symbol: string, side: string = TradeSide.Long) => {
			const trade = (await readTrades()).find(
				(row) => row.symbol === symbol && row.side === side,
			);
			if (!trade) throw Error("The trade is not there.");
			return trade;
		};
		const fillsOf = async (tradeId: number) =>
			(await readFills()).filter((fill) => fill.tradeId === tradeId);

		it("records each fill, closes the position with the next file, and opens it again after an undo", async () => {
			const applied = await commit(await stage());
			expect(applied.summary).toMatchObject({
				reconciled: true,
				actualMutations: 4,
			});
			expect(Number(applied.summary.accountDelta)).toBeCloseTo(349.9);
			const open = await tradeOf("ALFA");
			expect(open).toMatchObject({
				status: TradeStatus.Open,
				executionCount: 3,
				netPnl: null,
			});
			const fills = await fillsOf(open.id);
			expect(fills).toEqual([
				expect.objectContaining({ kind: ExecutionKind.Entry, quantity: "50" }),
				expect.objectContaining({ kind: ExecutionKind.Entry, quantity: "50" }),
				expect.objectContaining({
					kind: ExecutionKind.Exit,
					quantity: "40",
					realizedPnl: "199",
				}),
			]);

			const next = await stage(NEXT_FILLS);
			const closed = await commit(next);
			expect(Number(closed.summary.accountBefore)).toBeCloseTo(349.9);
			expect(Number(closed.summary.accountDelta)).toBeCloseTo(647.8);
			expect(await readTrades()).toHaveLength(4);
			expect(await tradeOf("ALFA")).toMatchObject({
				id: open.id,
				status: TradeStatus.Closed,
				executionCount: 4,
				netPnl: "797.8",
			});

			await undo(next);
			expect(await tradeOf("ALFA")).toMatchObject({
				id: open.id,
				status: TradeStatus.Open,
				executionCount: 3,
				exitDate: null,
			});
			expect(await fillsOf(open.id)).toEqual(fills);

			const again = await commit(await stage(NEXT_FILLS));
			expect(Number(again.summary.accountDelta)).toBeCloseTo(647.8);
			expect(await readTrades()).toHaveLength(4);
		});

		it("splits the fill that turns a long into a short", async () => {
			await commit(await stage());
			expect(await tradeOf("CHRL")).toMatchObject({
				status: TradeStatus.Closed,
				quantity: "100",
				fees: "2",
				netPnl: "198",
			});
			expect(await tradeOf("CHRL", TradeSide.Short)).toMatchObject({
				status: TradeStatus.Open,
				quantity: "50",
				fees: "0.5",
			});
		});

		it("adds nothing the second time, and an undo removes the trades and their fills", async () => {
			const first = await stage();
			await commit(first);
			const before = await readTrades();
			const second = await stage();
			expect(second.summary.counts).toEqual({ duplicate: 4 });
			await commit(second);
			expect(await readTrades()).toEqual(before);
			await undo(first);
			expect(await readTrades()).toEqual([]);
			expect(await readFills()).toEqual([]);
			expect((await stage()).summary.counts).toEqual({ reimport: 4 });
		});

		it("counts the loss that the broker moved to a purchase when that position closes", async () => {
			const [buy, sell] = FIRST_FILLS.filter(({ symbol }) => symbol === "BRVO");
			const moved = {
				...buy,
				id: "203",
				at: "20260415;100000",
				result: "47.1",
			};
			const exit = { ...sell, id: "204", at: "20260416;100000", tax: "0" };
			const opened = await commit(await stage([buy, sell, moved]));
			expect(opened.summary.reconciled).toBe(true);
			expect(Number(opened.summary.accountDelta)).toBeCloseTo(-47.1);
			const closed = await commit(await stage([{ ...exit, result: "-42.1" }]));
			expect(closed.summary.reconciled).toBe(true);
			expect(Number(closed.summary.accountBefore)).toBeCloseTo(-47.1);
			expect(Number(closed.summary.accountDelta)).toBe(5);
		});

		it("waits for an answer about a sale without a purchase", async () => {
			const sale = { ...FIRST_FILLS[2], effect: "", result: "0" };
			const batch = await stage([sale]);
			await expect(commit(batch)).rejects.toThrow();
			expect(await readTrades()).toEqual([]);
			await commit(batch, [{ rowNumber: 1, action: ImportAction.Insert }]);
			expect(await tradeOf("ALFA", TradeSide.Short)).toMatchObject({
				status: TradeStatus.Open,
				quantity: "40",
			});
		});

		it("does not offer to group its trades, and refuses a fill by hand", async () => {
			await commit(await stage());
			expect(
				await groups.loadGroupSuggestions(session.userId, portfolioId),
			).toEqual([]);
			const { id, editRevision } = await tradeOf("ALFA");
			await expect(
				positions.loadPositionForWrite(session.userId, id, editRevision),
			).rejects.toThrow("Broker rows cannot get manual fills");
		});
	},
);
