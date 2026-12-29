// @vitest-environment node
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { matchBrokerRows } from "@/lib/broker-match";
import {
	type BrokerRecord,
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import { summarizeImport } from "@/lib/import-reconciliation";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";
import { collidingCases, seededRandom } from "./broker-match-fixture";

// Runs in `npm run verify` on the seeded database, as positions.integration.test.ts.
const CASES = 150;
const verifyUrl = process.env.VERIFY_DATABASE_URL;

describe.skipIf(!verifyUrl)("records that a broker sync loads", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let records: typeof import("@/db/import-records");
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
		records = await import("@/db/import-records");
	});
	afterAll(async () => {
		if (users.length)
			await db.delete(schema.user).where(orm.inArray(schema.user.id, users));
	});

	async function newAccounts(count: number) {
		const userId = `match-${randomUUID()}`;
		await db.insert(schema.user).values({
			id: userId,
			name: "Match Fixture",
			email: `${userId}@jottrade.test`,
			emailVerified: false,
		});
		users.push(userId);
		const created = await db
			.insert(schema.portfolios)
			.values(
				Array.from({ length: count }, () => ({
					userId,
					name: "Match",
					currency: "USD",
				})),
			)
			.returning();
		return created.map(({ id }) => ({ userId, portfolioId: id }));
	}
	type Account = Awaited<ReturnType<typeof newAccounts>>[number];
	type SavedCase = {
		account: Account;
		kind: ImportKind;
		snapshots: BrokerRecord[];
		identities: { fingerprint: string; state: string }[];
	};

	const tradeValues = ({ account, snapshots }: SavedCase) =>
		snapshots.flatMap((item, index) => {
			if (item.kind !== ImportKind.Trades) return [];
			return {
				...item,
				...account,
				side: item.side as TradeSide,
				status: item.status as TradeStatus,
				entryDate: new Date(item.entryDate),
				exitDate: item.exitDate ? new Date(item.exitDate) : null,
				deletedAt: index % 3 === 2 ? new Date() : null,
			};
		});
	const flowValues = ({ account, snapshots }: SavedCase) =>
		snapshots.flatMap((item) =>
			item.kind === ImportKind.Adjustments
				? {
						...account,
						amount: item.amount,
						occurredAt: new Date(item.occurredAt),
						brokerSource: item.brokerSource,
					}
				: [],
		);
	async function save(cases: SavedCase[]) {
		const [{ account }] = cases;
		const batchId = randomUUID();
		await db.insert(schema.importBatches).values({
			...account,
			id: batchId,
			kind: ImportKind.Trades,
			fileName: "fixture",
			fileHash: "fixture",
			sourceCurrency: "USD",
			rows: [],
			summary: summarizeImport([]),
			expiresAt: new Date(),
		});
		const trades = cases.flatMap(tradeValues);
		const flows = cases.flatMap(flowValues);
		const identities = cases.flatMap((item) =>
			item.identities.map(({ fingerprint, state }) => ({
				...item.account,
				kind: item.kind,
				batchId,
				fingerprint,
				state,
				recordedRecordId: 0,
			})),
		);
		if (trades.length) await db.insert(schema.trades).values(trades);
		if (flows.length) await db.insert(schema.cashFlows).values(flows);
		if (identities.length)
			await db.insert(schema.importIdentities).values(identities);
	}
	/** The answer from every record of the account. */
	async function matchWholeAccount(
		{ portfolioId }: Account,
		kind: ImportKind,
		rows: ImportPreviewRow[],
		identities: Parameters<typeof matchBrokerRows>[2],
	) {
		const { cashFlows, trades } = schema;
		const stored =
			kind === ImportKind.Trades
				? (
						await db
							.select()
							.from(trades)
							.where(orm.eq(trades.portfolioId, portfolioId))
							.orderBy(trades.id)
					).map((row) => ({
						id: row.id,
						revision: row.editRevision,
						snapshot: records.storedTradeSnapshot(row),
						importHash: row.importHash,
						notes: row.notes,
						initialRiskAmount: row.initialRiskAmount,
						initialRiskSnapshot: row.initialRiskSnapshot,
						isGroupedLeg: row.groupedIntoId !== null,
						isInBin: row.deletedAt !== null,
						reason: "Existing trade",
					}))
				: (
						await db
							.select()
							.from(cashFlows)
							.where(orm.eq(cashFlows.portfolioId, portfolioId))
							.orderBy(cashFlows.id)
					).map((row) => ({
						id: row.id,
						revision: row.editRevision,
						snapshot: records.storedAdjustmentSnapshot(row),
						importHash: row.importHash,
						notes: row.note,
						reason: "Existing adjustment",
					}));
		return matchBrokerRows(rows, stored, identities);
	}
	/** The number of rows that each query returned. */
	async function countRows(run: () => Promise<unknown>) {
		const query = vi.spyOn(Pool.prototype, "query");
		try {
			await run();
			const results = await Promise.all(
				query.mock.results.map((result) => result.value),
			);
			return results.map((result) => result.rows.length);
		} finally {
			query.mockRestore();
		}
	}

	it("gives the same answer as all records of the account", async () => {
		const nextCase = collidingCases(seededRandom(7));
		const cases = Array.from({ length: CASES }, nextCase);
		const accounts = await newAccounts(CASES);
		const saved = cases.map((item, index) => ({
			...item,
			account: accounts[index],
		}));
		await save(saved);
		// Another user with the same records.
		const [other] = await newAccounts(1);
		await save(
			saved.map((item) => ({ ...item, account: other, identities: [] })),
		);
		await Promise.all(
			saved.map(async ({ account, kind, rows, identities }, index) => {
				const { userId, portfolioId } = account;
				expect(
					await records.loadBrokerMatches(userId, portfolioId, kind, rows),
					`case ${index}`,
				).toEqual(await matchWholeAccount(account, kind, rows, identities));
			}),
		);
	}, 30_000);

	it("loads no trade for a known position, and only near trades for a new one", async () => {
		const [account] = await newAccounts(1);
		const { userId, portfolioId } = account;
		const at = (minute: number) =>
			new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
		const trade = (minute: number, brokerSource: string | null) => ({
			kind: ImportKind.Trades,
			symbol: "EURUSD",
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			entryDate: at(minute),
			entryPrice: "1.1",
			quantity: "0.1",
			exitDate: at(minute + 5),
			exitPrice: "1.2",
			fees: "0",
			netPnl: "5",
			returnPercent: null,
			brokerSource,
			brokerTicket: `${minute}`,
			brokerProfit: null,
			brokerCommission: null,
			brokerSwap: null,
			brokerCloseReason: null,
			importHash: null,
		});
		await save([
			{
				account,
				kind: ImportKind.Trades,
				snapshots: Array.from({ length: 300 }, (_, index) =>
					trade(index * 10, index % 2 ? "exness_api" : "exness"),
				),
				identities: [
					{ fingerprint: "known", state: "active" },
					{ fingerprint: "unrelated", state: "active" },
				],
			},
		]);
		const row = (fingerprint: string): ImportPreviewRow => ({
			rowNumber: 2,
			source: {},
			issues: [],
			record: { ...trade(40, "exness_api"), brokerTicket: "new" },
			fingerprint,
			legacyHash: null,
			action: ImportAction.Insert,
			reason: "",
			candidates: [],
			occurrence: 0,
			targetId: null,
			expectedRevision: null,
		});
		const load = (rows: ImportPreviewRow[]) => () =>
			records.loadBrokerMatches(userId, portfolioId, ImportKind.Trades, rows);

		expect(await countRows(load([row("known")]))).toEqual([1]);
		expect(await countRows(load([row("fresh")]))).toEqual([0, 1, 0]);
	});
});
