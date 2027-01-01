import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ACCOUNT_ARCHIVED } from "@/lib/account";
import { AccountEntryKind } from "@/lib/account-entry";
import { Broker } from "@/lib/broker";
import { ImportKind } from "@/lib/import-batch";
import { PropEntryKind } from "@/lib/prop-entry";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { askServer, needsOf } from "./ai-request";
import { type BinFixture, openBinFixture } from "./trade-bin-fixture";

// Runs in `npm run verify` on the seeded database.
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const NEW_TRADE = {
	symbol: "EURUSD",
	side: TradeSide.Long,
	status: TradeStatus.Open,
	entryDate: "2026-09-02T08:00:00Z",
	entryPrice: "1.1",
	quantity: "0.1",
};

describe.skipIf(!process.env.VERIFY_DATABASE_URL)("an archived account", () => {
	let fixture: BinFixture;
	let accounts: typeof import("@/server/portfolioActions");
	let archive: typeof import("@/server/accountArchiveActions");

	beforeAll(async () => {
		fixture = await openBinFixture(session);
		accounts = await import("@/server/portfolioActions");
		archive = await import("@/server/accountArchiveActions");
	});
	afterAll(() => fixture.close());

	const put = (id: number) => archive.archiveTradingAccount({ data: { id } });
	const use = (id: number) => archive.restoreTradingAccount({ data: { id } });
	const read = async (id: number) =>
		(await accounts.getAccounts()).find((account) => account.id === id);

	/** A user whose first account is the default one and has a closed trade. */
	async function twoAccounts() {
		const trade = await fixture.newTrade();
		const other = await fixture.newAccount();
		await accounts.ensureDefaultAccount();
		return { trade, id: trade.portfolioId, other };
	}

	/** Every row of the user without the two columns that the archive changes. */
	async function rowsOfUser() {
		const { db, orm } = fixture;
		const { sql } = orm;
		const named = await db.execute<{ name: string }>(
			sql`SELECT table_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'user_id' ORDER BY 1`,
		);
		return Promise.all(
			named.rows.map(async ({ name }) => {
				const { rows } = await db.execute(
					sql`SELECT to_jsonb(t) - 'archived_at' - 'is_default' AS row FROM ${sql.identifier(name)} t WHERE t.user_id = ${session.userId} ORDER BY 1`,
				);
				return [name, rows];
			}),
		);
	}

	it("keeps every record, also after it is in use again", async () => {
		const { id } = await twoAccounts();
		const { db, schema } = fixture;
		await db.insert(schema.riskRuleVersions).values({
			userId: session.userId,
			portfolioId: id,
			version: 1,
			rules: {},
			timezone: "UTC",
		} as never);
		await db.insert(schema.propEntries).values({
			userId: session.userId,
			portfolioId: id,
			kind: PropEntryKind.ChallengeFee,
			occurredOn: "2026-08-03",
			amount: "300.00",
			currency: "USD",
		});
		const before = await rowsOfUser();
		const figures = await read(id);
		await put(id);
		expect(await rowsOfUser()).toEqual(before);
		expect(await read(id)).toMatchObject({
			archivedAt: expect.any(String),
			balance: figures?.balance,
			tradeCount: 1,
		});
		await use(id);
		expect(await rowsOfUser()).toEqual(before);
		expect(await read(id)).toEqual({ ...figures, isDefault: false });
	});

	it("gives the default to another account, and a second press changes nothing", async () => {
		const { id, other } = await twoAccounts();
		expect(await read(id)).toMatchObject({ isDefault: true });
		await Promise.all([put(id), put(id)]);
		const first = await read(id);
		expect(first).toMatchObject({ isDefault: false });
		expect(await read(other)).toMatchObject({ isDefault: true });
		await put(id);
		expect(await read(id)).toEqual(first);
		await accounts.ensureDefaultAccount();
		expect(await read(id)).toMatchObject({ isDefault: false });
	});

	it("keeps the last account in use, also when two tabs archive at one moment", async () => {
		const { id, other } = await twoAccounts();
		const { openSampleAccount, removeSampleAccount } = await import(
			"@/server/sampleAccountActions"
		);
		const { accountId } = await openSampleAccount({
			data: { timeZone: "UTC" },
		});
		await expect(put(accountId)).rejects.toThrow("Remove the sample account");
		const results = await Promise.allSettled([put(id), put(other)]);
		expect(results.filter(({ status }) => status === "rejected")).toHaveLength(
			1,
		);
		const inUse = (await accounts.getAccounts()).filter(
			({ archivedAt, isSample }) => !archivedAt && !isSample,
		);
		expect(inUse).toMatchObject([{ isDefault: true }]);
		await expect(put(inUse[0].id)).rejects.toThrow("only account that you use");
		await removeSampleAccount();
	});

	it("gives a new account when the last one in use is deleted", async () => {
		const { id, other } = await twoAccounts();
		await put(id);
		await accounts.deleteAccount({
			data: { id: other, confirmName: "Bin account" },
		});
		const all = await accounts.getAccounts();
		expect(all).toHaveLength(2);
		expect(all[0]).toMatchObject({ name: "Main account", isDefault: true });
		expect(all[1]).toMatchObject({ id, isDefault: false });
	});

	it("is not for another user", async () => {
		const { id } = await twoAccounts();
		await fixture.newUser();
		await expect(put(id)).rejects.toThrow("Account not found.");
		await expect(use(id)).rejects.toThrow("Account not found.");
	});

	it("does not count in All accounts, also when an old page still asks for it", async () => {
		const { id, other, trade } = await twoAccounts();
		await fixture.newTrade({}, other);
		const { getAnalytics } = await import("@/server/getAnalytics");
		const { getTrades } = await import("@/server/getTrades");
		const group = { currency: "USD", ids: [id, other] };
		const pnl = async (portfolioId: number | typeof group) =>
			(await getAnalytics({ data: { portfolioId } } as never)).stats.totalPnL;
		const before = await pnl(group);
		await put(id);
		expect(await pnl(group)).toBe(await pnl(other));
		expect(await pnl(group)).not.toBe(before);
		const own = await getTrades({ data: { portfolioId: id } } as never);
		expect(JSON.stringify(own)).toContain(`"id":${trade.id}`);
		await use(id);
		expect(await pnl(group)).toBe(before);
	});

	it("takes no new record, and its open trade can still close", async () => {
		const { id, other } = await twoAccounts();
		const open = await fixture.newTrade(
			{
				status: TradeStatus.Open,
				exitDate: null,
				exitPrice: null,
				netPnl: null,
			},
			id,
		);
		const elsewhere = await fixture.newTrade({}, other);
		await put(id);
		const { updateTrade } = await import("@/server/tradeActions");
		const { addCashFlow } = await import("@/server/cashFlowActions");
		const { stageImport } = await import("@/server/importActions");
		const { connectBroker } = await import("@/server/brokerActions");
		await expect(
			fixture.createTrade({ data: { ...NEW_TRADE, portfolioId: id } } as never),
		).rejects.toThrow(ACCOUNT_ARCHIVED);
		await expect(
			updateTrade({
				data: { id: elsewhere.id, portfolioId: id },
			} as never),
		).rejects.toThrow(ACCOUNT_ARCHIVED);
		await expect(
			addCashFlow({
				data: {
					portfolioId: id,
					occurredAt: "2026-09-02",
					amount: 10,
					kind: AccountEntryKind.Deposit,
				},
			}),
		).rejects.toThrow(ACCOUNT_ARCHIVED);
		await expect(
			stageImport({
				data: {
					portfolioId: id,
					kind: ImportKind.Trades,
					fileName: "a.csv",
					csv: "ticket\n1",
					sourceCurrency: "USD",
				},
			}),
		).rejects.toThrow(ACCOUNT_ARCHIVED);
		await expect(
			connectBroker({
				data: {
					broker: Broker.Exness,
					accountId: "1",
					apiKey: "x".repeat(20),
					privateKey: "a".repeat(128),
					portfolioId: id,
				},
			}),
		).rejects.toThrow(ACCOUNT_ARCHIVED);
		await updateTrade({
			data: {
				id: open.id,
				exitPrice: "1.2",
				exitDate: "2026-09-03T08:00:00Z",
				status: TradeStatus.Closed,
			},
		} as never);
		expect(await fixture.read(open.id)).toMatchObject({
			status: TradeStatus.Closed,
		});
	});

	/** Archives the account directly after the next write checked it, as another tab can. */
	function archiveAfterCheck(id: number) {
		const query = Pool.prototype.query;
		let hasArchived = false;
		const spy = vi
			.spyOn(Pool.prototype, "query")
			.mockImplementation(async function (this: Pool, ...args: unknown[]) {
				const result = await Reflect.apply(query, this, args);
				const { text } = args[0] as { text: string };
				if (!hasArchived && text.includes('from "portfolios"')) {
					hasArchived = true;
					await put(id);
				}
				return result;
			} as never);
		return () => {
			spy.mockRestore();
			expect(hasArchived).toBe(true);
		};
	}

	it("refuses a record when the archive comes between the check and the write", async () => {
		const { id, other } = await twoAccounts();
		const elsewhere = await fixture.newTrade({}, other);
		const { updateTrade } = await import("@/server/tradeActions");
		const { addCashFlow } = await import("@/server/cashFlowActions");
		const before = await rowsOfUser();
		for (const write of [
			() =>
				fixture.createTrade({
					data: { ...NEW_TRADE, portfolioId: id },
				} as never),
			() =>
				updateTrade({ data: { id: elsewhere.id, portfolioId: id } } as never),
			() =>
				addCashFlow({
					data: {
						portfolioId: id,
						occurredAt: "2026-09-02",
						amount: 10,
						kind: AccountEntryKind.Deposit,
					},
				}),
		]) {
			const stop = archiveAfterCheck(id);
			try {
				await expect(write()).rejects.toThrow(ACCOUNT_ARCHIVED);
			} finally {
				stop();
			}
			await use(id);
		}
		expect(await rowsOfUser()).toEqual(before);
	});

	it("finds the trade of a retry whose first answer was lost", async () => {
		const { id } = await twoAccounts();
		const data = {
			...NEW_TRADE,
			portfolioId: id,
			clientDraftId: randomUUID(),
		};
		const first = await fixture.createTrade({ data } as never);
		await put(id);
		expect(await fixture.createTrade({ data } as never)).toMatchObject({
			id: first.id,
			duplicate: true,
		});
		await expect(
			fixture.createTrade({
				data: { ...data, clientDraftId: randomUUID() },
			} as never),
		).rejects.toThrow(ACCOUNT_ARCHIVED);
	});

	it("takes a payout of a prop challenge that is over", async () => {
		const { id } = await twoAccounts();
		const { db, schema, orm } = fixture;
		await db
			.update(schema.portfolios)
			.set({ startingBalance: "50000" })
			.where(orm.eq(schema.portfolios.id, id));
		await put(id);
		const figures = await read(id);
		const prop = await import("@/server/propEntryActions");
		await prop.addPropEntry({
			data: {
				portfolioId: id,
				kind: PropEntryKind.Payout,
				occurredOn: "2026-09-02",
				amount: 500,
				currency: "USD",
			},
		} as never);
		expect(await prop.getPropEntries()).toMatchObject([
			{ portfolioId: id, amount: 500 },
		]);
		expect(await read(id)).toEqual(figures);
	});

	it("is in the full archive with its date, and not on the page for an AI tool", async () => {
		const { id, other } = await twoAccounts();
		await put(id);
		const { loadArchiveTables } = await import("@/db/journal-archive");
		const tables = await loadArchiveTables(session.userId);
		expect(tables.accounts.find((account) => account.id === id)).toMatchObject({
			archivedAt: expect.any(Date),
		});
		expect(
			tables.accounts.find((account) => account.id === other),
		).toMatchObject({ archivedAt: null });
		expect(tables.trades).toHaveLength(1);
		const { createConnection } = await import("@/ai/connections");
		await expect(
			createConnection({
				userId: session.userId,
				clientId: "test-tool",
				name: "Test tool",
				timeZone: "UTC",
				accountIds: [id],
				readsNotes: false,
			}),
		).rejects.toThrow("Account not found.");
	});

	it("gives no data to an AI tool that could read it", async () => {
		const { id, other, trade } = await twoAccounts();
		const kept = await fixture.newTrade({}, other);
		const { createConnection, listConnections } = await import(
			"@/ai/connections"
		);
		const facts = {
			userId: session.userId,
			timeZone: "UTC",
			readsNotes: true,
		};
		const connect = async (accountIds: number[]) => ({
			...facts,
			id: await createConnection({
				...facts,
				clientId: "test-tool",
				name: "Test tool",
				accountIds,
			}),
		});
		const both = await connect([id, other]);
		const single = await connect([id]);
		await put(id);
		const { tools } = await askServer(both, "tools/list");
		for (const { name } of tools as { name: string }[]) {
			const call = (connection: typeof both, question: object) =>
				askServer(connection, "tools/call", { name, arguments: question });
			if (name === "list_accounts") {
				const { accounts: listed, archived } = JSON.parse(
					(await call(both, {})).content[0].text,
				);
				expect(listed).toMatchObject([{ id: other }]);
				expect(archived).toContain("archived 1 account");
				continue;
			}
			const named = await call(both, {
				...needsOf(name, trade.id),
				account: id,
			});
			expect(named.isError, name).toBe(true);
			expect(named.content[0].text).toContain("archived this account");
			const only = await call(single, needsOf(name, trade.id));
			expect(only.isError, name).toBe(true);
			expect(only.content[0].text).toContain("archived this account");
			// One account is left, so the tool does not have to name it.
			const rest = await call(both, needsOf(name, kept.id));
			expect(rest.isError, name).not.toBe(true);
		}
		expect(
			(await listConnections(session.userId)).flatMap(
				({ accounts: names }) => names,
			),
		).toContain("Bin account (archived)");
	});
});
