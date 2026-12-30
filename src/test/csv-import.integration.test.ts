import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type CsvFormat, FileField } from "@/lib/csv-format";
import { guessFormat } from "@/lib/csv-guess";
import {
	ImportAction,
	type ImportDecision,
	ImportKind,
	type ImportReceipt,
} from "@/lib/import-batch";
import { IN_BIN_REASON } from "@/lib/import-record";
import { InstrumentKind, QuantityUnit } from "@/lib/instruments";
import { TradeStatus } from "@/lib/trade";
import { COMMA_CSV, openTable, SEMICOLON_CSV } from "./csv-fixture";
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

const HEAD =
	"Symbol,Side,Qty,Open time,Entry price,Close time,Exit price,Net profit";
const openTrade = `${HEAD}\nEURUSD,Buy,0.10,2026-04-13 09:00:00,1.1000,,,`;
const closedTrade = `${HEAD}\nEURUSD,Buy,0.10,2026-04-13 09:00:00,1.1000,2026-04-20 10:00:00,1.1050,50.00`;

describe.skipIf(!process.env.VERIFY_DATABASE_URL)(
	"a CSV file with matched columns",
	() => {
		let fixture: BinFixture;
		let imports: typeof import("@/server/importActions");
		let formats: typeof import("@/server/importFormatActions");
		let portfolioId: number;

		beforeAll(async () => {
			fixture = await openBinFixture(session);
			imports = await import("@/server/importActions");
			formats = await import("@/server/importFormatActions");
		});
		afterAll(() => fixture.close());

		const start = async () => {
			await fixture.newUser();
			portfolioId = await fixture.newAccount();
		};
		const readTrades = () => {
			const { db, schema, orm } = fixture;
			return db
				.select()
				.from(schema.trades)
				.where(orm.eq(schema.trades.userId, session.userId))
				.orderBy(schema.trades.entryDate, schema.trades.id);
		};
		const formatOf = (csv: string, answers: Partial<CsvFormat> = {}) => {
			const { headerRow, table } = openTable(csv);
			const format = { ...guessFormat(table), timeZone: "UTC", ...answers };
			return { headerRow, format };
		};
		const stage = (csv: string, answers: Partial<CsvFormat> = {}) =>
			imports.stageImport({
				data: {
					portfolioId,
					kind: ImportKind.Trades,
					fileName: "broker.csv",
					sourceCurrency: "USD",
					csv,
					matched: { ...formatOf(csv, answers), name: "Broker" },
				},
			});
		const commit = (
			{ id, revision }: ImportReceipt,
			decisions: ImportDecision[] = [],
		) => imports.commitImport({ data: { batchId: id, revision, decisions } });
		const undo = ({ id }: ImportReceipt) =>
			imports.undoImportBatch({ data: { batchId: id } });
		const actions = ({ rows }: ImportReceipt) =>
			rows.map(({ action }) => action);

		it("imports, adds nothing the second time, and undoes only its own trades", async () => {
			await start();
			const byHand = await fixture.newTrade({ symbol: "GBPUSD" }, portfolioId);
			const first = await stage(SEMICOLON_CSV);
			expect(first.format?.name).toBe("Broker");
			const applied = await commit(first);
			expect(Number(applied.summary.accountDelta)).toBe(1000.25);
			const trades = await readTrades();
			expect(trades).toHaveLength(3);
			const imported = trades.filter(({ id }) => id !== byHand.id);
			for (const trade of imported) {
				expect(trade.brokerSource).toMatch(/^csv:/);
				expect(trade.notes).toBeNull();
			}

			const again = await stage(SEMICOLON_CSV);
			expect(actions(again)).toEqual(["duplicate", "duplicate", "exclude"]);
			await commit(again);
			expect(await readTrades()).toEqual(trades);

			await undo(first);
			expect((await readTrades()).map(({ id }) => id)).toEqual([byHand.id]);
			const back = await stage(SEMICOLON_CSV);
			expect(actions(back).slice(0, 2)).toEqual(["reimport", "reimport"]);
			await commit(back);
			expect(await readTrades()).toHaveLength(3);
		});

		it("does not add the trades again after a change of the time zone", async () => {
			await start();
			await commit(await stage(COMMA_CSV));
			const before = await readTrades();
			const moved = await stage(COMMA_CSV, { timeZone: "Asia/Bangkok" });
			expect(actions(moved)).toEqual(["ambiguous", "ambiguous"]);
			await expect(commit(moved)).rejects.toThrow("resolve this row");
			expect(await readTrades()).toEqual(before);

			await commit(
				moved,
				moved.rows.map(({ rowNumber, candidates: [candidate] }) => ({
					rowNumber,
					action: ImportAction.Correct,
					targetId: candidate.id,
					expectedRevision: candidate.revision,
				})),
			);
			const after = await readTrades();
			expect(after.map(({ id }) => id)).toEqual(before.map(({ id }) => id));
			expect(after[0].entryDate?.toISOString()).toBe(
				"2026-04-13T02:00:00.000Z",
			);
			expect(
				actions(await stage(COMMA_CSV, { timeZone: "Asia/Bangkok" })),
			).toEqual(["duplicate", "duplicate"]);
		});

		it("closes an open trade with the next file, and opens it again after an undo", async () => {
			await start();
			await commit(await stage(openTrade));
			const [open] = await readTrades();
			expect(open).toMatchObject({ status: TradeStatus.Open, netPnl: null });
			const next = await stage(closedTrade);
			expect(actions(next)).toEqual(["correct"]);
			await commit(next);
			const [closed, ...others] = await readTrades();
			expect(others).toEqual([]);
			expect(closed).toMatchObject({ id: open.id, status: TradeStatus.Closed });
			expect(Number(closed.netPnl)).toBe(50);

			await undo(next);
			const [reopened] = await readTrades();
			expect(reopened).toMatchObject({
				id: open.id,
				status: TradeStatus.Open,
				exitDate: null,
				netPnl: null,
			});
			await commit(await stage(closedTrade));
			expect(await readTrades()).toHaveLength(1);
		});

		it("undoes a trade with a loss that rounds to zero percent", async () => {
			await start();
			const batch = await stage(
				`${HEAD}\nEURUSD,Buy,0.10,2026-04-13 09:00,1.10000,2026-04-13 10:00,1.09999,-0.10`,
			);
			await commit(batch);
			await undo(batch);
			expect(await readTrades()).toEqual([]);
		});

		it("protects the currency of a calculated result, also on a trade logged by hand", async () => {
			await start();
			const logged = await fixture.newTrade(
				{
					status: TradeStatus.Open,
					exitDate: null,
					exitPrice: null,
					netPnl: null,
				},
				portfolioId,
			);
			const batch = await stage(
				"Symbol,Side,Qty,Open time,Entry price,Close time,Exit price\nEURUSD,Buy,0.1,2026-09-01 08:00,1.1,2026-09-01 10:00,1.105",
			);
			const [{ rowNumber, candidates }] = batch.rows;
			await commit(batch, [
				{
					rowNumber,
					action: ImportAction.Correct,
					targetId: logged.id,
					expectedRevision: candidates[0].revision,
				},
			]);
			const [trade] = await readTrades();
			expect(trade).toMatchObject({ id: logged.id, importHash: null });
			expect(trade.pnlCalculationSnapshot).toBeTruthy();
			const { getCurrencyUse } = await import("@/server/portfolioActions");
			const use = await getCurrencyUse({
				data: { id: portfolioId, currency: "EUR" },
			});
			expect(use).toMatchObject({ calculatedTrades: 1 });
		});

		it("leaves a deleted trade in the bin", async () => {
			await start();
			await commit(await stage(COMMA_CSV));
			const [deleted] = await readTrades();
			await fixture.remove(deleted.id);
			const again = await stage(COMMA_CSV);
			expect(again.rows[0]).toMatchObject({
				action: ImportAction.Duplicate,
				reason: IN_BIN_REASON,
			});
		});

		it("calculates a result with the saved contract of the symbol, and undoes it", async () => {
			await start();
			const { saveSymbol } = await import("@/server/savedSymbolActions");
			await saveSymbol({
				data: {
					symbol: "IBOV26",
					market: InstrumentKind.Future,
					sizeUnit: QuantityUnit.Contracts,
					pointValue: "20",
					tickSize: "0.5",
					quoteCurrency: "USD",
				},
			});
			const csv =
				"Symbol,Side,Qty,Open time,Entry price,Close time,Exit price\nIBOV26,Buy,2,2026-04-13 09:00,100,2026-04-13 10:00,103";
			const batch = await stage(csv);
			await commit(batch);
			const [trade] = await readTrades();
			expect(Number(trade.netPnl)).toBe(120);
			expect(trade.pnlCalculationSnapshot).toMatchObject({
				contractSize: "20",
			});
			await undo(batch);
			expect(await readTrades()).toEqual([]);
		});

		it("repairs one row, and keeps the others", async () => {
			await start();
			const batch = await stage(COMMA_CSV.replace("Buy", "Sideways"));
			expect(actions(batch)).toEqual(["error", "insert"]);
			const [row] = batch.rows;
			const repaired = await imports.repairImportRow({
				data: {
					batchId: batch.id,
					revision: batch.revision,
					rowNumber: row.rowNumber,
					source: { ...row.source, Side: "Buy" } as Record<string, string>,
				},
			});
			expect(actions(repaired)).toEqual(["insert", "insert"]);
			await commit(repaired);
			expect(await readTrades()).toHaveLength(2);
		});

		it("refuses a file while an answer is missing", async () => {
			await start();
			await expect(stage(COMMA_CSV, { timeZone: null })).rejects.toThrow(
				"Still needed: Time zone",
			);
			const { format } = formatOf(COMMA_CSV);
			const columns = { ...format.columns };
			delete columns[FileField.Size];
			await expect(stage(COMMA_CSV, { columns })).rejects.toThrow(
				"Still needed: Size",
			);
			expect(await readTrades()).toEqual([]);
		});

		it("saves, replaces, renames and deletes a matching of its owner only", async () => {
			await start();
			const owner = session.userId;
			const { format } = formatOf(COMMA_CSV);
			const saved = await formats.saveImportFormat({
				data: { name: "Broker", format },
			});
			const zoned = { ...format, timeZone: "Europe/Berlin" };
			await formats.saveImportFormat({
				data: { name: "Broker", format: zoned },
			});
			expect(await formats.getImportFormats()).toEqual([
				{ id: saved.id, name: "Broker", format: zoned },
			]);
			const other = formatOf(SEMICOLON_CSV).format;
			await expect(
				formats.saveImportFormat({ data: { name: "Broker", format: other } }),
			).rejects.toThrow("Another matching has this name");
			await formats.saveImportFormat({
				data: { name: "Second", format: other },
			});
			await expect(
				formats.renameImportFormat({ data: { id: saved.id, name: "Second" } }),
			).rejects.toThrow("Another matching has this name");
			await formats.renameImportFormat({
				data: { id: saved.id, name: "First" },
			});

			await fixture.newUser();
			expect(await formats.getImportFormats()).toEqual([]);
			await expect(
				formats.deleteImportFormat({ data: { id: saved.id } }),
			).rejects.toThrow("not there");
			await expect(
				formats.renameImportFormat({ data: { id: saved.id, name: "Mine" } }),
			).rejects.toThrow("not there");
			session.userId = owner;
			await formats.deleteImportFormat({ data: { id: saved.id } });
			expect(
				(await formats.getImportFormats()).map(({ name }) => name),
			).toEqual(["Second"]);
		});

		it("adds nothing for an Exness file that was imported before this feature", async () => {
			const { db, schema, orm } = fixture;
			await start();
			const csv = `${tradeHeaders}\n101,EURUSD,buy,0.10,2026-09-01 08:00:00,2026-09-01 10:00:00,1.1000,1.1050,50.00,-0.70,2.00`;
			const stageExness = () =>
				imports.stageImport({
					data: {
						portfolioId,
						kind: ImportKind.Trades,
						fileName: "exness.csv",
						sourceCurrency: "USD",
						csv,
					},
				});
			const first = await stageExness();
			expect(first.format).toBeNull();
			await commit(first);
			const [identity] = await db
				.select()
				.from(schema.importIdentities)
				.where(orm.eq(schema.importIdentities.userId, session.userId));
			expect(identity.sourceFingerprint).toBeNull();
			const before = await readTrades();
			expect(before[0].pnlCalculationSnapshot).toBeNull();
			const again = await stageExness();
			expect(actions(again)).toEqual(["duplicate"]);
			await commit(again);
			expect(await readTrades()).toEqual(before);
		});
	},
);
