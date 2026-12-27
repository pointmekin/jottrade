// @vitest-environment node
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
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
import { TradeSide, TradeStatus } from "@/lib/trade";
import {
	type CurrencyFixture,
	currencyFixture,
	gold,
	share,
} from "./account-currency-fixture";

// Runs in `npm run verify` on the seeded database, as prop-limits.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

let fixture: CurrencyFixture;

describe.skipIf(!verifyUrl)("a write while the currency changes", () => {
	let risk: typeof import("@/server/tradeRiskActions");
	let connections: typeof import("@/db/broker-connections");

	beforeAll(async () => {
		fixture = await currencyFixture(verifyUrl, session);
		risk = await import("@/server/tradeRiskActions");
		connections = await import("@/db/broker-connections");
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});
	afterAll(() => fixture.cleanUp());

	/** Runs `other` one time, directly after the first pooled query with this text. */
	function afterQuery(text: string, other: () => Promise<unknown>) {
		const query = Pool.prototype.query;
		const state = { hasRun: false };
		vi.spyOn(Pool.prototype, "query").mockImplementation(async function (
			this: Pool,
			...args: unknown[]
		) {
			const result = await Reflect.apply(query, this, args);
			const isMatch = (args[0] as { text: string }).text.includes(text);
			if (isMatch && !state.hasRun) {
				state.hasRun = true;
				await other();
			}
			return result;
		} as typeof query);
		return state;
	}

	it("refuses the change when a trade arrives after the check", async () => {
		const id = await fixture.newAccount();
		const state = afterQuery('"calculatedTrades"', () => fixture.log(id));
		await expect(fixture.change(id, "USD")).rejects.toThrow("1 trade in EUR");
		expect(state.hasRun).toBe(true);
		expect(await fixture.currencyOf(id)).toBe("EUR");
	});

	it("refuses a rename when a converted trade arrives after the check", async () => {
		const id = await fixture.newAccount();
		await fixture.deposit(id);
		const state = afterQuery('"calculatedTrades"', () =>
			fixture.log(id, { ...gold, symbol: "EURUSD" }),
		);
		await expect(fixture.change(id, "USD", true)).rejects.toThrow(
			"1 trade in EUR",
		);
		expect(state.hasRun).toBe(true);
		expect(await fixture.currencyOf(id)).toBe("EUR");
	});

	const writes: [string, (id: number) => Promise<unknown>][] = [
		["trade", (id) => fixture.log(id)],
		["deposit", (id) => fixture.deposit(id)],
		[
			"limit",
			(id) =>
				fixture.accounts.updateAccount({
					data: { id, currency: "EUR", profitTarget: "800" },
				}),
		],
		[
			"rule",
			(id) =>
				fixture.rules.saveRiskRules({
					data: { portfolioId: id, rules: { maxTradeRiskAmount: "50" } },
				}),
		],
	];
	it.each(writes)(
		"refuses a %s when the currency changes after its read",
		async (_name, write) => {
			const id = await fixture.newAccount();
			const state = afterQuery('from "portfolios"', () =>
				fixture.change(id, "USD"),
			);
			await expect(write(id)).rejects.toThrow(
				"The currency of this account changed while you worked",
			);
			vi.restoreAllMocks();
			expect(state.hasRun).toBe(true);
			const use = await fixture.accounts.getCurrencyUse({ data: { id } });
			expect(use).toMatchObject({
				currency: "USD",
				trades: 0,
				deposits: 0,
				hasLimits: false,
				hasRuleAmounts: false,
			});
		},
	);

	it("refuses an edit and a correction that calculated in the old currency", async () => {
		const id = await fixture.newAccount();
		const tradeId = await fixture.log(id);
		const edits = [
			() =>
				fixture.trading.updateTrade({
					data: { id: tradeId, exitPrice: "120", expectedRevision: 0 },
				}),
			() =>
				risk.correctTradeInitialRisk({
					data: {
						id: tradeId,
						expectedRevision: 0,
						reason: "Wrong stop",
						symbol: share.symbol,
						side: share.side,
						entryDate: share.entryDate,
						entryPrice: share.entryPrice,
						quantity: share.quantity,
						initialStopPrice: "90",
						confirmedUnitQuoteCurrency: "EUR",
					},
				}),
		];
		for (const [index, edit] of edits.entries()) {
			const to = index ? "EUR" : "USD";
			const state = afterQuery('from "portfolios"', () =>
				fixture.change(id, to, true),
			);
			await expect(edit()).rejects.toThrow("changed while you worked");
			vi.restoreAllMocks();
			expect(state.hasRun).toBe(true);
			expect(await fixture.tradeRow(tradeId)).toMatchObject({
				netPnl: "100.00",
				initialRiskAmount: "50",
				initialRiskSnapshot: { accountCurrency: to },
			});
		}
	});

	it("does not group rows in the old currency", async () => {
		const id = await fixture.newAccount();
		const { trades } = fixture.schema;
		const row = {
			userId: session.userId,
			portfolioId: id,
			symbol: "EURUSD",
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			entryDate: new Date(share.entryDate),
			exitDate: new Date(share.exitDate),
			entryPrice: "1.1",
			exitPrice: "1.2",
			quantity: "1",
			netPnl: "5",
		};
		const legs = await fixture.db
			.insert(trades)
			.values([
				{ ...row, importHash: randomUUID() },
				{ ...row, importHash: randomUUID() },
			])
			.returning({ id: trades.id });
		const { groupBrokerRows } = await import("@/db/position-groups");
		const group = () =>
			groupBrokerRows(
				session.userId,
				id,
				legs.map((leg) => leg.id),
			);
		const state = afterQuery('from "portfolios"', () =>
			fixture.forceCurrency(id, "USD"),
		);
		await expect(group()).rejects.toThrow("changed while you worked");
		vi.restoreAllMocks();
		expect(state.hasRun).toBe(true);
		expect(await group()).toBeGreaterThan(0);
	});

	it("does not connect a broker to an account that changed", async () => {
		const id = await fixture.newAccount();
		await expect(
			connections.insertConnection(
				{ portfolioId: id, currency: "USD" },
				{
					userId: session.userId,
					broker: Broker.Exness,
					externalAccountId: randomUUID(),
					encryptedKey: "unused",
					keyHint: "unused",
				},
			),
		).rejects.toThrow("changed while you connected it");
	});

	it("never has a trade in the old currency after requests at the same moment", async () => {
		for (let round = 0; round < 15; round++) {
			const id = await fixture.newAccount();
			const [changed, logged, funded] = await Promise.allSettled([
				fixture.change(id, "USD"),
				fixture.log(id),
				fixture.deposit(id),
			]);
			const use = await fixture.accounts.getCurrencyUse({ data: { id } });
			expect(use.currency).toBe(changed.status === "fulfilled" ? "USD" : "EUR");
			expect(use.trades).toBe(logged.status === "fulfilled" ? 1 : 0);
			expect(use.deposits).toBe(funded.status === "fulfilled" ? 1 : 0);
			const stored = await fixture.db
				.select({ plan: fixture.schema.trades.initialRiskSnapshot })
				.from(fixture.schema.trades)
				.where(fixture.orm.eq(fixture.schema.trades.portfolioId, id));
			for (const { plan } of stored)
				expect(plan?.accountCurrency).toBe(use.currency);
		}
	}, 30_000);
});
