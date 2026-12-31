import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { Broker } from "@/lib/broker";
import { ImportAction, ImportKind } from "@/lib/import-batch";
import { IN_BIN_REASON } from "@/lib/import-record";
import { TradeStatus } from "@/lib/trade";
import {
	FAKE_API_KEY,
	FAKE_PRIVATE_KEY,
	sampleAccount,
	startFakeExness,
} from "../../scripts/verify/fake-exness";
import { tradeHeaders } from "./import-sql-fixture";
import { readStatement } from "./statement-fixture";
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
// The pause between history requests is for the request limit of Exness. The local
// fake has no limit, and the pauses took 4.4 s of the longest test.
vi.mock("@/broker/broker-error", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/broker/broker-error")>()),
	wait: async () => {},
}));

const CSV = [
	tradeHeaders,
	"5000,EURUSD,buy,0.10,2026-09-01 08:00:00,2026-09-01 10:00:00,1.1000,1.1050,50.00,-0.70,2.00",
	"5001,EURUSD,buy,0.10,2026-09-01 09:00:00,2026-09-01 11:00:00,1.1000,1.1050,50.00,-0.70,2.00",
].join("\n");
const HOUR_MS = 3_600_000;

describe.skipIf(!process.env.VERIFY_DATABASE_URL)(
	"imports and syncs with a trade in the bin",
	() => {
		let fixture: BinFixture;
		let imports: typeof import("@/server/importActions");
		let statements: typeof import("@/server/statementActions");
		let broker: typeof import("@/server/brokerActions");
		let stopExness: (() => void) | undefined;

		beforeAll(async () => {
			fixture = await openBinFixture(session);
			imports = await import("@/server/importActions");
			statements = await import("@/server/statementActions");
			broker = await import("@/server/brokerActions");
		});
		afterEach(() => {
			stopExness?.();
			stopExness = undefined;
			vi.unstubAllEnvs();
		});
		afterAll(() => fixture.close());

		const readTrades = () => {
			const { db, schema, orm } = fixture;
			return db
				.select()
				.from(schema.trades)
				.where(orm.eq(schema.trades.userId, session.userId))
				.orderBy(schema.trades.entryDate, schema.trades.id);
		};
		const commit = ({ id, revision }: { id: string; revision: number }) =>
			imports.commitImport({ data: { batchId: id, revision, decisions: [] } });
		const stageCsv = (portfolioId: number) =>
			imports.stageImport({
				data: {
					portfolioId,
					kind: ImportKind.Trades,
					fileName: "trades.csv",
					sourceCurrency: "USD",
					csv: CSV,
				},
			});
		const stageStatement = async (portfolioId: number) =>
			(
				await statements.stageStatement({
					data: {
						portfolioId,
						fileName: "statement.pdf",
						statement: readStatement(),
					},
				})
			).batch;

		it.each([
			["CSV file", stageCsv],
			["statement", stageStatement],
		])(
			"does not add a deleted trade again from the same %s",
			async (_name, stage) => {
				await fixture.newUser();
				const portfolioId = await fixture.newAccount();
				await commit(await stage(portfolioId));
				const before = await readTrades();
				const [deleted] = before;
				await fixture.remove(deleted.id);
				const inBin = await readTrades();

				const again = await stage(portfolioId);
				const [row, ...others] = again.rows;
				expect(row).toMatchObject({
					action: ImportAction.Duplicate,
					reason: IN_BIN_REASON,
				});
				expect(others.map(({ reason }) => reason)).not.toContain(IN_BIN_REASON);
				await commit(again);
				expect(await readTrades()).toEqual(inBin);

				await fixture.restore(deleted.id);
				expect(await readTrades()).toEqual(before);
				await commit(await stage(portfolioId));
				expect(await readTrades()).toEqual(before);
			},
		);

		it("offers the trade again after it is gone for good", async () => {
			await fixture.newUser();
			const portfolioId = await fixture.newAccount();
			await commit(await stageCsv(portfolioId));
			const [deleted] = await readTrades();
			await fixture.remove(deleted.id);
			await fixture.removeForGood(deleted.id);
			const again = await stageCsv(portfolioId);
			expect(again.rows[0].action).toBe(ImportAction.Ambiguous);
			expect(again.rows[0].reason).toContain("removed");
		});

		it("leaves a deleted trade out of the undo of its import, until it is back", async () => {
			await fixture.newUser();
			const portfolioId = await fixture.newAccount();
			const batch = await stageCsv(portfolioId);
			await commit(batch);
			const [deleted] = await readTrades();
			await fixture.remove(deleted.id);

			const undo = () =>
				imports.undoImportBatch({ data: { batchId: batch.id } });
			expect((await undo()).state).toBe("partially-undone");
			expect((await readTrades()).map(({ id }) => id)).toEqual([deleted.id]);
			const { outcomes } = await imports.getImportBatch({
				data: { batchId: batch.id },
			});
			expect(outcomes[0]).toMatchObject({
				undoState: "protected",
				undoReason: expect.stringContaining("Deleted trades"),
			});

			await fixture.restore(deleted.id);
			expect((await undo()).state).toBe("undone");
			expect(await readTrades()).toEqual([]);
		});

		/** An account with position 9003 open at the broker. The trade of it is in the bin. */
		async function deletedOpenPosition() {
			const account = sampleAccount();
			const exness = await startFakeExness(account);
			stopExness = exness.stop;
			vi.stubEnv("EXNESS_API_URL", exness.url);
			await fixture.newUser();
			const { connectionId } = await broker.connectBroker({
				data: {
					broker: Broker.Exness,
					apiKey: FAKE_API_KEY,
					privateKey: FAKE_PRIVATE_KEY,
					accountId: account.id,
					portfolioId: null,
				},
			});
			const open = (await readTrades()).find(
				({ status }) => status === TradeStatus.Open,
			);
			if (!open) throw new Error("The sample account has no open position.");
			await fixture.remove(open.id);
			const close = (id: string, volume: string, rest: string | null) => {
				account.deals.push({
					id,
					time: new Date(Date.now() - HOUR_MS / Number(id)),
					type: "close",
					position: "9003",
					direction: "sell",
					symbol: "EURUSD",
					volume,
					price: "1.1030",
					profit: "10",
				});
				account.balance = (Number(account.balance) + 10).toFixed(2);
				account.positions = rest
					? account.positions.map((item) => ({ ...item, volume: rest }))
					: [];
			};
			const sync = async () => {
				const result = await broker.syncBroker({ data: { connectionId } });
				expect(result.error).toBeNull();
				return result;
			};
			return { open, close, sync };
		}

		it("does not touch a deleted position that closes at the broker, and closes it after a restore", async () => {
			const { open, close, sync } = await deletedOpenPosition();
			const inBin = await readTrades();
			await sync();
			close("7", "0.1", "0.1");
			expect(await sync()).toMatchObject({ trades: 0, needsReview: 0 });
			close("8", "0.1", null);
			expect(await sync()).toMatchObject({ trades: 0, needsReview: 0 });
			expect(await readTrades()).toEqual(inBin);

			await fixture.restore(open.id);
			await sync();
			const parts = (await readTrades()).filter(
				({ brokerTicket }) => brokerTicket === open.brokerTicket,
			);
			expect(parts.map(({ status }) => status)).toEqual([
				TradeStatus.Closed,
				TradeStatus.Closed,
			]);
			expect(parts.map(({ netPnl }) => Number(netPnl))).toEqual([10, 10]);
			expect(parts.map(({ id }) => id)).toContain(open.id);
			const count = (await readTrades()).length;
			await sync();
			expect(await readTrades()).toHaveLength(count);
		});

		it("does not add a position again that was open when it was deleted for good", async () => {
			const { open, close, sync } = await deletedOpenPosition();
			await fixture.removeForGood(open.id);
			const rest = await readTrades();
			expect(await sync()).toMatchObject({ trades: 0, needsReview: 0 });
			close("7", "0.1", "0.1");
			expect(await sync()).toMatchObject({ trades: 0, needsReview: 0 });
			close("8", "0.1", null);
			expect(await sync()).toMatchObject({ trades: 0, needsReview: 0 });
			expect(await readTrades()).toEqual(rest);
		});
	},
);
