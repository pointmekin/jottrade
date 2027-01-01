import type { SQL } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AccountFilter } from "@/lib/analysis-scope";
import {
	dayOrderGroups,
	HabitGroup,
	sequenceGroups,
	waitGroups,
} from "@/lib/insights";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";
import { counted } from "./trade-fixtures";

// Runs in `npm run verify` on the seeded database, as habit-filter.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const ALICE = "seed-alice";
const BOB = "seed-bob";
const MINUTE = 60_000;
const ACCOUNTS = 40;
const LARGE_ACCOUNT_TRADES = 400;
// An add to a losing trade is not found in SQL. `habit-filter.integration.test.ts` has it.
const GROUPS: HabitGroup[] = Object.values(HabitGroup).filter(
	(habit) => habit !== HabitGroup.AddedToLosing,
);

/** Two of them contain a change of the clock in New York. */
const STARTS = ["2026-03-08T04:00Z", "2026-11-01T03:00Z", "2026-06-10T15:00Z"];
const STEPS = [1, 5 * MINUTE, 15 * MINUTE, 60 * MINUTE, 240 * MINUTE];
const RESULTS = ["-20", "-0.01", "0", "10", null];
const STATUSES = [
	TradeStatus.Closed,
	TradeStatus.Closed,
	TradeStatus.Closed,
	TradeStatus.Open,
	TradeStatus.Pending,
];
const CLOCKS = [
	{ timeZone: "UTC", dayEndsAt: 0 },
	{ timeZone: "Asia/Bangkok", dayEndsAt: 5 },
	{ timeZone: "America/New_York", dayEndsAt: 17 },
];

/** The same numbers on each run. */
function randomFrom(seed: number) {
	let state = seed;
	return (below: number) => {
		state = (state * 48271) % 2147483647;
		return state % below;
	};
}

const pick = <T>(random: (below: number) => number, values: T[]) =>
	values[random(values.length)];

/** A few trades on a few moments, so entries and exits have equal times. */
function smallAccount(portfolioId: number, index: number, legOf: number) {
	const random = randomFrom(index * 7919 + 17);
	const start = Date.parse(pick(random, STARTS));
	const step = pick(random, STEPS);
	const moments = 2 + random(9);
	return Array.from({ length: 2 + random(12) }, () => {
		const entry = start + random(moments) * step;
		const exit = entry + random(moments) * step;
		const trade = {
			userId: random(12) ? ALICE : BOB,
			portfolioId,
			symbol: "EURUSD",
			side: TradeSide.Long,
			status: pick(random, STATUSES),
			entryDate: new Date(entry),
			executionCount: random(5) ? 0 : 3,
			groupedIntoId: random(9) ? null : legOf,
		};
		if (trade.status !== TradeStatus.Closed) return trade;
		return {
			...trade,
			exitDate: random(9) ? new Date(exit) : null,
			netPnl: pick(random, RESULTS),
		};
	});
}

type PlanNode = {
	"Actual Rows": number;
	"Actual Loops": number;
	"Rows Removed by Join Filter"?: number;
	Plans?: PlanNode[];
};

/** The rows that all steps of a plan made or compared. The time of a machine does not change it. */
function rowsHandled(node: PlanNode): number {
	const own = node["Actual Rows"] + (node["Rows Removed by Join Filter"] ?? 0);
	return (node.Plans ?? [])
		.map(rowsHandled)
		.reduce((sum, rows) => sum + rows, own * node["Actual Loops"]);
}

describe.skipIf(!verifyUrl)("The habit filter on trades at equal times", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let conditions: typeof import("@/db/trade-filter");
	let portfolioIds: number[] = [];
	let largeId = 0;

	const inGroup = (filter: AccountFilter, habit: HabitGroup) =>
		conditions.tradeConditions(ALICE, { ...filter, habits: [habit] });

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		conditions = await import("@/db/trade-filter");
		const accounts = await db
			.insert(schema.portfolios)
			.values(
				Array.from({ length: ACCOUNTS + 1 }, (_, index) => ({
					userId: ALICE,
					name: `Habit order fixture ${index}`,
				})),
			)
			.returning({ id: schema.portfolios.id });
		[largeId, ...portfolioIds] = accounts.map(({ id }) => id);
		const start = Date.parse(STARTS[2]);
		const large = await db
			.insert(schema.trades)
			.values(
				Array.from({ length: LARGE_ACCOUNT_TRADES }, (_, index) => ({
					userId: ALICE,
					portfolioId: largeId,
					symbol: "EURUSD",
					side: TradeSide.Long,
					status: TradeStatus.Closed,
					entryDate: new Date(start + index * 60 * MINUTE),
					exitDate: new Date(start + index * 60 * MINUTE + 30 * MINUTE),
					netPnl: index % 2 ? "-5" : "5",
				})),
			)
			.returning({ id: schema.trades.id });
		await db
			.insert(schema.trades)
			.values(
				portfolioIds.flatMap((id, index) =>
					smallAccount(id, index, large[0].id),
				),
			);
		await db.execute(orm.sql`analyze ${schema.trades}`);
	});

	afterAll(async () => {
		if (!db || !largeId) return;
		// The legs point to a trade of the large account, so they go first.
		for (const ids of [portfolioIds, [largeId]])
			await db
				.delete(schema.portfolios)
				.where(orm.inArray(schema.portfolios.id, ids));
	});

	it("gives the groups of insights.ts in each small account and in all of them", async () => {
		const { trades } = schema;
		const idsOf = new Map(GROUPS.map((habit) => [habit, new Set<number>()]));
		const check = async (portfolioId: number, index: number) => {
			const clock = CLOCKS[index % CLOCKS.length];
			const filter = { portfolioId, ...clock };
			const matches = Object.fromEntries(
				GROUPS.map((habit) => [
					habit,
					orm.sql<boolean>`${inGroup(filter, habit) as SQL}`.as(habit),
				]),
			);
			const rows = await db
				.select({ trade: trades, ...matches })
				.from(trades)
				.where(conditions.tradeConditions(ALICE, filter));
			const history = rows.map(({ trade }) => {
				const row = trade as typeof trades.$inferSelect;
				return { ...row, ...counted(Number(row.netPnl ?? 0)) };
			});
			const groupings = [
				sequenceGroups(history),
				dayOrderGroups(history, clock),
				waitGroups(history),
			];
			for (const [at, { id }] of history.entries()) {
				const expected = groupings.map((groupOf) => groupOf(id));
				for (const habit of expected) if (habit) idsOf.get(habit)?.add(id);
				const row = rows[at] as Record<string, unknown>;
				expect(
					GROUPS.filter((habit) => row[habit]),
					`trade ${id} of account ${portfolioId}`,
				).toEqual(GROUPS.filter((habit) => expected.includes(habit)));
			}
		};
		for (const [index, id] of portfolioIds.entries()) await check(id, index);

		// A group of accounts, each with the clock of its account.
		const accounts = portfolioIds.map((portfolioId, index) => ({
			portfolioId,
			...CLOCKS[index % CLOCKS.length],
		}));
		for (const [habit, expected] of idsOf) {
			expect(expected.size, habit).toBeGreaterThan(0);
			const inAccounts = accounts.map((each) => ({ ...each, habits: [habit] }));
			const rows = await db
				.select({ id: trades.id })
				.from(trades)
				.where(conditions.listOf(ALICE, inAccounts));
			expect(new Set(rows.map(({ id }) => id)), habit).toEqual(expected);
		}
	}, 60_000);

	// A join of each entry with each exit compares about 80,000 pairs here.
	it.each(GROUPS)(
		"reads a large account in a few passes for %s",
		async (habit) => {
			const { trades } = schema;
			const query = db
				.select({ id: trades.id })
				.from(trades)
				.where(inGroup({ portfolioId: largeId, ...CLOCKS[1] }, habit));
			const { rows } = await db.execute<{ "QUERY PLAN": { Plan: PlanNode }[] }>(
				orm.sql`explain (analyze, timing off, format json) ${query.getSQL()}`,
			);
			const plan = rows[0]["QUERY PLAN"][0].Plan;
			expect(rowsHandled(plan)).toBeLessThan(70 * LARGE_ACCOUNT_TRADES);
			// After a join with the ids, the Trades list compares each trade with each partial exit.
			expect(JSON.stringify(plan)).not.toContain("Nested Loop");
		},
	);
});
