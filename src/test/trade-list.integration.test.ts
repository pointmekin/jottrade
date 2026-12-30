import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { toDayKey } from "@/lib/date";
import { PlanAdherence } from "@/lib/playbook-check";
import { ExecutionKind } from "@/lib/position";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { checkTarget } from "../../scripts/db/target";

// Needs the disposable, seeded database of `npm run verify`. See user-isolation.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

// Seed facts from scripts/db/seed-accounts.ts.
const ALICE = "seed-alice";
const ALICE_ACCOUNT = 1;
/** Has more trades than one page. */
const SAM = "seed-sam";
const SAM_ACCOUNT = 7;
const TRADER = "list-trader";
const BANGKOK = "Asia/Bangkok";

describe.skipIf(!verifyUrl)("the Trades list", () => {
	let reads: typeof import("@/server/getTrades");
	let calendar: typeof import("@/server/calendarActions");
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let account: number;

	const at = (text: string) => new Date(`${text}Z`);
	const trade = (values: object) => ({
		userId: TRADER,
		portfolioId: account,
		symbol: "EURUSD",
		side: TradeSide.Long,
		status: TradeStatus.Closed,
		quantity: "1",
		...values,
	});

	async function readAll(data: { portfolioId: number; timeZone?: string }) {
		const first = await reads.getTrades({ data });
		const pages = Math.ceil(first.total / first.pageSize);
		const rest = await Promise.all(
			Array.from({ length: pages - 1 }, (_, index) =>
				reads.getTrades({ data: { ...data, page: index + 2 } }),
			),
		);
		return [first, ...rest];
	}

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("Needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		reads = await import("@/server/getTrades");
		calendar = await import("@/server/calendarActions");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		await db.insert(schema.user).values({
			id: TRADER,
			name: "List trader",
			email: "list-trader@example.invalid",
		});
		[{ id: account }] = await db
			.insert(schema.portfolios)
			.values({ userId: TRADER, name: "List", currency: "USD" })
			.returning({ id: schema.portfolios.id });
		const rows = await db
			.insert(schema.trades)
			.values([
				trade({
					symbol: "OLDOPEN",
					status: TradeStatus.Open,
					entryDate: at("2026-01-05T10:00:00"),
				}),
				trade({
					symbol: "OLDPENDING",
					status: TradeStatus.Pending,
					entryDate: at("2026-01-06T10:00:00"),
				}),
				trade({
					symbol: "OLDCLOSED",
					entryDate: at("2026-01-05T10:00:00"),
					exitDate: at("2026-01-05T11:00:00"),
					netPnl: "500",
				}),
				// March 2 in UTC, March 3 in Bangkok.
				trade({
					symbol: "LATE",
					entryDate: at("2026-03-02T10:00:00"),
					exitDate: at("2026-03-02T20:00:00"),
					netPnl: "10",
				}),
				trade({
					symbol: "PARTS",
					entryDate: at("2026-03-01T10:00:00"),
					exitDate: at("2026-03-03T10:00:00"),
					netPnl: "30",
				}),
			] as (typeof schema.trades.$inferInsert)[])
			.returning({ id: schema.trades.id, symbol: schema.trades.symbol });
		const parts = rows.find(({ symbol }) => symbol === "PARTS")?.id as number;
		const fill = (
			sequence: number,
			kind: ExecutionKind,
			day: string,
			pnl?: string,
		) =>
			({
				userId: TRADER,
				portfolioId: account,
				tradeId: parts,
				kind,
				executedAt: at(`${day}T10:00:00`),
				price: "1",
				quantity: kind === ExecutionKind.Entry ? "2" : "1",
				realizedPnl: pnl,
				sequence,
			}) as typeof schema.tradeExecutions.$inferInsert;
		await db
			.insert(schema.tradeExecutions)
			.values([
				fill(1, ExecutionKind.Entry, "2026-03-01"),
				fill(2, ExecutionKind.Exit, "2026-03-02", "12"),
				fill(3, ExecutionKind.Exit, "2026-03-03", "18"),
			]);
	});

	afterAll(async () => {
		if (account) await db.delete(schema.user).where(eq(schema.user.id, TRADER));
		session.userId = "";
	});

	it("gives each day the sum of its rows over every page, as in Calendar", async () => {
		session.userId = SAM;
		for (const timeZone of ["UTC", BANGKOK]) {
			const data = { portfolioId: SAM_ACCOUNT, timeZone };
			const pages = await readAll(data);
			expect(pages.length).toBeGreaterThan(1);
			const sums = new Map<string, number>();
			for (const row of pages.flatMap((page) => page.trades)) {
				if (row.status !== TradeStatus.Closed) continue;
				const day = toDayKey(row.exitDate ?? row.entryDate, timeZone);
				sums.set(day, (sums.get(day) ?? 0) + Number(row.netPnl));
			}
			const days = Object.assign({}, ...pages.map((page) => page.days));
			expect(Object.keys(days).sort()).toEqual([...sums.keys()].sort());
			const { days: results } = await calendar.getDailyResults({
				data: { ...data, to: "2030-01-01T00:00:00.000Z" },
			});
			for (const [day, sum] of sums) {
				expect(days[day].netPnl).toBeCloseTo(sum, 6);
				expect(results[day].netPnl).toBeCloseTo(sum, 6);
			}
			const total = [...sums.values()].reduce((sum, value) => sum + value, 0);
			expect(pages[0].closedSummary.netPnl).toBeCloseTo(total, 6);
		}
	});

	it("keeps open and pending trades from before the period, and nothing else", async () => {
		session.userId = TRADER;
		const data = {
			portfolioId: account,
			timeZone: "UTC",
			dateFrom: "2026-03-01T00:00:00.000Z",
			dateTo: "2026-03-31T23:59:59.999Z",
		};
		const list = await reads.getTrades({ data });
		expect(list.trades.map(({ symbol }) => symbol)).toEqual([
			"OLDOPEN",
			"OLDPENDING",
			"PARTS",
			"LATE",
		]);
		expect(list).toMatchObject({
			total: 4,
			closedSummary: { count: 2, netPnl: 40 },
			open: { count: 1, earlier: 1 },
			pending: { count: 1, earlier: 1 },
		});
		const ids = list.trades.map(({ id }) => id);
		expect(await reads.getTradeIds({ data })).toEqual(ids);
		expect(
			await reads.getTradeNeighbours({ data: { ...data, id: ids[1] } }),
		).toMatchObject({ previousId: ids[0], nextId: ids[2], total: 4 });
		expect(
			await reads.getTradeCounts({
				data: {
					filters: [data, { ...data, status: TradeStatus.Closed }],
				},
			}),
		).toEqual([4, 2]);
		const before = { ...data, dateTo: "2026-01-05T23:59:59.999Z" };
		const early = await reads.getTrades({
			data: { ...before, dateFrom: "2026-01-01T00:00:00.000Z" },
		});
		expect(early.trades.map(({ symbol }) => symbol)).toEqual([
			"OLDOPEN",
			"OLDCLOSED",
		]);
	});

	it("counts a position on the day of its last exit, and names the earlier part", async () => {
		session.userId = TRADER;
		const read = async (timeZone: string) =>
			(await reads.getTrades({ data: { portfolioId: account, timeZone } }))
				.days;
		expect(await read("UTC")).toMatchObject({
			"2026-03-03": { count: 1, netPnl: 30, earlierPnl: 12 },
			"2026-03-02": { count: 1, netPnl: 10, earlierPnl: null },
		});
		expect(await read(BANGKOK)).toMatchObject({
			"2026-03-03": { count: 2, netPnl: 40, earlierPnl: 12 },
		});
	});

	it("marks a day as reviewed only when its daily review is complete", async () => {
		session.userId = TRADER;
		const review = (periodStart: string, status: string) =>
			({
				userId: TRADER,
				portfolioId: account,
				kind: "DAILY",
				status,
				periodStart,
				periodEndExclusive: "2026-03-04",
				timezoneSnapshot: "UTC",
				weekStartsOnSnapshot: 1,
				currencySnapshot: "USD",
			}) as typeof schema.reviewPeriods.$inferInsert;
		await db
			.insert(schema.reviewPeriods)
			.values([
				review("2026-03-03", "COMPLETE"),
				review("2026-03-02", "DRAFT"),
			]);
		const { days } = await reads.getTrades({
			data: { portfolioId: account, timeZone: "UTC" },
		});
		expect(days["2026-03-03"].isReviewed).toBe(true);
		expect(days["2026-03-02"].isReviewed).toBe(false);
	});

	it("counts for each filter what the list then shows", async () => {
		session.userId = ALICE;
		const [{ id: tagId }] = await db
			.select({ id: schema.tags.id })
			.from(schema.tags)
			.where(eq(schema.tags.userId, ALICE));
		const [{ id: setupId }] = await db
			.select({ id: schema.strategies.id })
			.from(schema.strategies)
			.where(eq(schema.strategies.userId, ALICE));
		const base = { portfolioId: ALICE_ACCOUNT, timeZone: BANGKOK };
		const filters = [
			base,
			{ ...base, tagIds: [tagId] },
			{ ...base, setupId },
			{ ...base, setupId: "none" as const },
			{ ...base, side: TradeSide.Short, mistake: ["Oversized"] },
			{ ...base, weekday: 2 },
			{ ...base, ruleCheck: RuleOutcome.NotSet },
			{ ...base, adherence: PlanAdherence.Unchecked },
			{ ...base, dateFrom: "2026-02-01T00:00:00.000Z" },
		];
		const lists = await Promise.all(
			filters.map((data) => reads.getTrades({ data })),
		);
		const totals = lists.map(({ total }) => total);
		expect(new Set(totals).size).toBeGreaterThan(3);
		expect(await reads.getTradeCounts({ data: { filters } })).toEqual(totals);
	});

	it("finds a trade by each of its mistakes, and by a whole word only", async () => {
		session.userId = TRADER;
		const values = [
			"FOMO,Oversize Position",
			"Oversize Position",
			"FOMOX",
			null,
		];
		await db.insert(schema.trades).values(
			values.map(
				(mistake) =>
					trade({
						symbol: "SEVERAL",
						mistake,
						entryDate: at("2026-02-03T10:00:00"),
						exitDate: at("2026-02-03T11:00:00"),
					}) as typeof schema.trades.$inferInsert,
			),
		);
		const count = async (mistake: string[]) =>
			(
				await reads.getTrades({
					data: { portfolioId: account, symbol: "SEVERAL", mistake },
				})
			).total;
		expect(await count(["FOMO"])).toBe(1);
		expect(await count(["Oversize Position"])).toBe(2);
		expect(await count(["FOMO", "Oversize Position"])).toBe(2);
	});

	it("counts only the trades of the user", async () => {
		session.userId = TRADER;
		await expect(
			reads.getTradeCounts({
				data: { filters: [{ portfolioId: ALICE_ACCOUNT }] },
			}),
		).resolves.toEqual([0]);
	});

	it("keeps a note and a mistake that are saved at the same moment", async () => {
		session.userId = TRADER;
		const reviews = await import("@/server/tradeReviewActions");
		const [{ id }] = await db
			.insert(schema.trades)
			.values(
				trade({
					symbol: "BOTH",
					entryDate: at("2026-02-02T10:00:00"),
					exitDate: at("2026-02-02T11:00:00"),
				}) as typeof schema.trades.$inferInsert,
			)
			.returning({ id: schema.trades.id });
		const read = async () => {
			const [row] = await db
				.select()
				.from(schema.trades)
				.where(eq(schema.trades.id, id));
			return { notes: row.notes, mistake: row.mistake };
		};
		const choose = (expected: string, mistake: string) =>
			reviews.saveTradeMistake({ data: { id, expected: [expected], mistake } });

		await Promise.all([
			reviews.saveTradeReviewAnnotation({
				data: {
					portfolioId: account,
					id,
					expectedRevision: 0,
					notes: "Waited.",
				},
			}),
			choose("", "FOMO"),
		]);
		expect(await read()).toEqual({ notes: "Waited.", mistake: "FOMO" });

		await choose("", "FOMO");
		await expect(choose("", "Chased")).rejects.toThrow("Another tab");
		session.userId = "seed-bob";
		await expect(choose("FOMO", "Chased")).rejects.toThrow("Another tab");
		expect(await read()).toEqual({ notes: "Waited.", mistake: "FOMO" });
	});

	it("says if a rating was set before or after the exit", async () => {
		session.userId = TRADER;
		const reviews = await import("@/server/tradeReviewActions");
		const [{ id }] = await db
			.insert(schema.trades)
			.values(
				trade({
					symbol: "RATED",
					status: TradeStatus.Open,
					entryDate: at("2026-02-03T10:00:00"),
				}) as typeof schema.trades.$inferInsert,
			)
			.returning({ id: schema.trades.id });
		const rate = (rating: number | null) =>
			reviews.saveExecutionRating({ data: { id, rating } });
		const read = async () => {
			const saved = await reads.getTradeById({
				data: { portfolioId: account, id },
			});
			return [saved?.executionRating, saved?.isRatedAfterExit];
		};

		expect(await read()).toEqual([null, null]);
		await rate(0);
		expect(await read()).toEqual([0, false]);
		await db
			.update(schema.trades)
			.set({ status: TradeStatus.Closed, exitDate: at("2026-02-03T11:00:00") })
			.where(eq(schema.trades.id, id));
		expect(await read()).toEqual([0, false]);
		await rate(8);
		expect(await read()).toEqual([8, true]);

		session.userId = "seed-bob";
		await expect(rate(1)).rejects.toThrow("not there any more");
		session.userId = TRADER;
		expect(await read()).toEqual([8, true]);
		await rate(null);
		expect(await read()).toEqual([null, null]);
	});
});
