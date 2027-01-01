import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { HabitGroup, sequenceGroups, waitGroups } from "@/lib/insights";
import { EMPTY_REVIEW_FIELDS, ReviewKind } from "@/lib/review";
import { countInReview } from "@/lib/review-trades";
import { TradeSide, TradeStatus } from "@/lib/trade";
import {
	type BreakevenSetting,
	BreakevenUnit,
	outcomeOf,
	TradeOutcome,
} from "@/lib/trade-outcome";
import { UTC_DAY } from "@/lib/trading-day";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as habit-filter.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const CURRENCY = "USD";
const REVIEW_DAY = "2026-03-03";
const OFF: BreakevenSetting = {
	breakevenWithin: null,
	breakevenUnit: BreakevenUnit.Amount,
};
const WITHIN_5 = { ...OFF, breakevenWithin: "5" };
const WITHIN_TENTH_R = {
	breakevenWithin: "0.1",
	breakevenUnit: BreakevenUnit.R,
};

/** The same numbers on each run. */
function randomFrom(seed: number) {
	let state = seed;
	return <T>(values: readonly T[]) => {
		state = (state * 48271) % 2147483647;
		return values[state % values.length];
	};
}

const byId = (a: number, b: number) => a - b;

describe.skipIf(!verifyUrl)("win, loss and breakeven in the database", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let history: typeof import("@/db/account-history");
	let accounts: typeof import("@/server/portfolioActions");
	let insights: typeof import("@/server/getInsights");
	let scopes: typeof import("@/db/closed-scope");
	const ids: number[] = [];

	const scopeOf = (portfolioId: number) => ({ portfolioId, timeZone: "UTC" });
	const analyticsOf = async (
		portfolioId: number | { currency: string; ids: number[] },
	) => {
		const { getAnalytics } = await import("@/server/getAnalytics");
		const { stats } = await getAnalytics({
			data: { portfolioId, timeZone: "UTC" },
		});
		return stats;
	};
	const set = (id: number, setting: BreakevenSetting) =>
		accounts.updateAccount({ data: { id, ...setting } });
	const factsOf = async (id: number) =>
		db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, id));

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		history = await import("@/db/account-history");
		accounts = await import("@/server/portfolioActions");
		insights = await import("@/server/getInsights");
		scopes = await import("@/db/closed-scope");
		session.userId = ALICE;

		const made = await db
			.insert(schema.portfolios)
			.values(
				["Off", "Amount", "R"].map((name) => ({
					userId: ALICE,
					name: `Breakeven ${name}`,
					currency: CURRENCY,
					reviewTimezone: "UTC",
				})),
			)
			.returning({ id: schema.portfolios.id });
		ids.push(...made.map(({ id }) => id));
		const pick = randomFrom(240);
		// The results are on, inside and outside the edges of each range.
		const rows = Array.from({ length: 300 }, (_, index) => {
			const entry = Date.UTC(2026, 2, 2) + index * 47 * 60_000;
			const gross = pick([0, 0.1, 4.99, 5, 5.01, 20, 20.01, 35, 90]);
			const fees = pick([0, 0.2, 7, 12.35, 0.0456, 1.235, 1.2345]);
			const risk = pick([null, "0", "50", "200", "333.33"]);
			const isClosed = index % 11 !== 0;
			return {
				userId: ALICE,
				symbol: pick(["EURUSD", "XAUUSD"]),
				side: TradeSide.Long,
				status: isClosed ? TradeStatus.Closed : TradeStatus.Open,
				entryDate: new Date(entry),
				entryPrice: "100",
				quantity: "1",
				exitDate: isClosed
					? new Date(entry + pick([5, 30, 90]) * 60_000)
					: null,
				fees: pick([String(fees), null]),
				netPnl: isClosed ? (gross * pick([1, -1]) - fees).toFixed(2) : null,
				initialRiskAmount: risk,
				initialRiskSnapshot: risk
					? ({ accountCurrency: pick([CURRENCY, CURRENCY, "EUR"]) } as never)
					: null,
			};
		});
		for (const portfolioId of ids)
			await db
				.insert(schema.trades)
				.values(rows.map((row) => ({ ...row, portfolioId })));
		await set(ids[1], WITHIN_5);
		await set(ids[2], WITHIN_TENTH_R);
	});

	afterAll(async () => {
		if (ids.length) {
			await db
				.delete(schema.reviewPeriods)
				.where(orm.inArray(schema.reviewPeriods.portfolioId, ids));
			await db
				.delete(schema.portfolios)
				.where(orm.inArray(schema.portfolios.id, ids));
		}
		session.userId = "";
	});

	it("gives each trade the outcome of the TypeScript rule", async () => {
		const [id] = ids;
		const settings = [
			OFF,
			WITHIN_5,
			WITHIN_TENTH_R,
			{ ...OFF, breakevenWithin: "0" },
			{ ...OFF, breakevenWithin: "0.3" },
			{ ...OFF, breakevenWithin: "20.010" },
			{ breakevenWithin: "0", breakevenUnit: BreakevenUnit.R },
			{ breakevenWithin: "0.06", breakevenUnit: BreakevenUnit.R },
		];
		// Only the count: the other tests need trades whose fills are complete.
		const setFills = (executionCount: unknown) =>
			db
				.update(schema.trades)
				.set({ executionCount: executionCount as number })
				.where(orm.eq(schema.trades.portfolioId, id));
		await setFills(orm.sql`${schema.trades.id} % 6`);
		const facts = await factsOf(id);
		for (const setting of settings) {
			await set(id, setting);
			const { trades } = await history.loadAccountHistory(ALICE, id);
			const found = new Map(trades.map((row) => [row.id, row.outcome]));
			for (const fact of facts)
				expect(found.get(fact.id), JSON.stringify({ setting, fact })).toBe(
					outcomeOf(
						{
							...fact,
							riskCurrency: fact.initialRiskSnapshot?.accountCurrency,
						},
						{ ...setting, currency: CURRENCY },
					),
				);
			expect(new Set(found.values()).size).toBe(3);
		}
		await setFills(0);
		await set(id, OFF);
	});

	it("keeps the sign of the net result for each seed trade while it is off", async () => {
		const seeded = await db
			.select({ id: schema.portfolios.id, userId: schema.portfolios.userId })
			.from(schema.portfolios)
			.where(orm.like(schema.portfolios.userId, "seed-%"));
		let checked = 0;
		for (const { id, userId } of seeded.filter(({ id }) => !ids.includes(id))) {
			const { trades } = await history.loadAccountHistory(userId, id);
			for (const { netPnl, outcome } of trades)
				expect(outcome).toBe(outcomeOf({ netPnl }));
			checked += trades.length;
		}
		expect(checked).toBeGreaterThan(100);
	});

	it("keeps each money total, and uses the range of the account of each trade", async () => {
		const single = await Promise.all(ids.map(analyticsOf));
		const [off, amount, inR] = single;
		for (const on of [amount, inR]) {
			expect(on.breakevenTrades).toBeGreaterThan(off.breakevenTrades);
			expect(on.totalPnL).toBe(off.totalPnL);
			expect(on.totalBalance).toBe(off.totalBalance);
			expect(on.totalTrades).toBe(off.totalTrades);
			expect(on.profitFactor).toBe(off.profitFactor);
		}
		expect(amount.breakevenTrades).not.toBe(inR.breakevenTrades);

		const all = await analyticsOf({ currency: CURRENCY, ids });
		for (const count of [
			"winningTrades",
			"losingTrades",
			"breakevenTrades",
			"totalTrades",
		] as const)
			expect(all[count], count).toBe(
				single.reduce((sum, stats) => sum + stats[count], 0),
			);
	});

	it.each([0, 1, 2])(
		"counts the same in every place, account %i",
		async (at) => {
			const id = ids[at];
			const { getCalendarData } = await import("@/server/calendarActions");
			const { getTrades } = await import("@/server/getTrades");
			const stats = await analyticsOf(id);
			const performance = await insights.getPerformanceInsights({
				data: scopeOf(id),
			});
			const counts = {
				wins: stats.winningTrades,
				losses: stats.losingTrades,
				breakeven: stats.breakevenTrades,
			};
			const add = (rows: (typeof counts)[]) => ({
				wins: rows.reduce((sum, row) => sum + row.wins, 0),
				losses: rows.reduce((sum, row) => sum + row.losses, 0),
				breakeven: rows.reduce((sum, row) => sum + row.breakeven, 0),
			});
			for (const groups of [
				performance.byStrategy,
				performance.bySymbol,
				performance.bySession,
				performance.byWeekday,
				performance.bySide,
			])
				expect(add(groups)).toEqual(counts);

			const days = await getCalendarData({
				data: {
					...scopeOf(id),
					year: 2026,
					month: 3,
					from: "2026-03-01",
					to: "2026-04-01",
				},
			});
			const won = Object.values(days)
				.flatMap((day) => day.trades)
				.filter((trade) => trade.isWon);
			expect(won).toHaveLength(counts.wins);

			const list = await getTrades({
				data: {
					portfolioId: id,
					status: TradeStatus.Closed,
					page: 1,
				},
			});
			const { trades } = await history.loadAccountHistory(ALICE, id);
			const outcomes = new Map(
				trades.map((trade) => [trade.id, trade.outcome]),
			);
			expect(list.trades.length).toBeGreaterThan(20);
			for (const trade of list.trades)
				expect(trade.outcome).toBe(outcomes.get(trade.id));
		},
	);

	it("uses the range of the account of each trade in the win rate over time", async () => {
		const settings = [OFF, WITHIN_5, WITHIN_TENTH_R];
		const decided = await Promise.all(
			ids.map(async (id, at) =>
				(await factsOf(id)).flatMap((fact) => {
					if (!fact.exitDate) return [];
					const outcome = outcomeOf(
						{
							...fact,
							riskCurrency: fact.initialRiskSnapshot?.accountCurrency,
						},
						{ ...settings[at], currency: CURRENCY },
					);
					const day = fact.exitDate.toISOString().slice(0, 10);
					return [{ day, outcome }];
				}),
			),
		);
		const expectPoints = async (
			portfolioId: number | { currency: string; ids: number[] },
			trades: (typeof decided)[number],
		) => {
			const { overTime } = await insights.getPerformanceInsights({
				data: { portfolioId, timeZone: "UTC" },
			});
			expect(overTime.month).toHaveLength(1);
			expect(overTime.week.length).toBeGreaterThan(1);
			for (const point of [...overTime.month, ...overTime.week]) {
				const own = trades.filter(
					({ day }) => day >= point.from && day <= point.to,
				);
				const count = (outcome: TradeOutcome) =>
					own.filter((trade) => trade.outcome === outcome).length;
				const wins = count(TradeOutcome.Win);
				expect(point.count).toBe(own.length);
				expect(point.winRate, point.from).toBeCloseTo(
					(wins / (wins + count(TradeOutcome.Loss))) * 100,
					8,
				);
			}
			return overTime.month[0];
		};
		const [off, amount, inR] = await Promise.all(
			ids.map((id, at) => expectPoints(id, decided[at])),
		);
		expect(new Set([off, amount, inR].map((p) => p.winRate)).size).toBe(3);
		for (const on of [amount, inR])
			expect(on).toEqual({ ...off, winRate: on.winRate });
		await expectPoints({ currency: CURRENCY, ids }, decided.flat());
	});

	it.each([0, 1, 2])(
		"filters the trades after a loss, after a win and by the wait like the groups, account %i",
		async (at) => {
			const scope = { portfolioId: ids[at], ...UTC_DAY };
			const { accounts: loaded, closed } = await scopes.loadClosedScope(
				ALICE,
				scope,
			);
			const { trades } = loaded[0].history;
			const groupings = [sequenceGroups(trades), waitGroups(trades)];
			for (const habit of [
				HabitGroup.AfterLoss,
				HabitGroup.AfterWin,
				HabitGroup.WaitUnder15,
			]) {
				const expected = closed
					.map(({ id }) => id)
					.filter((id) => groupings.some((groupOf) => groupOf(id) === habit))
					.sort(byId);
				const filtered = await scopes.loadClosedScope(ALICE, {
					...scope,
					habits: [habit],
				});
				expect(expected.length, habit).toBeGreaterThan(0);
				expect(filtered.closed.map(({ id }) => id).sort(byId), habit).toEqual(
					expected,
				);
			}
		},
	);

	it("does not change a finished review or a saved rule check", async () => {
		const [id] = ids;
		const { getReviewPeriod, saveReviewPeriod } = await import(
			"@/server/reviewActions"
		);
		const review = {
			portfolioId: id,
			kind: ReviewKind.Daily,
			start: REVIEW_DAY,
		};
		const draft = await getReviewPeriod({ data: review });
		await saveReviewPeriod({
			data: {
				...review,
				expectedRevision: draft.revision,
				complete: true,
				fields: EMPTY_REVIEW_FIELDS,
			},
		});
		const [{ id: checked }] = await factsOf(id);
		await db
			.update(schema.trades)
			.set({ ruleCheck: { v: 1, items: [] } as never })
			.where(orm.eq(schema.trades.id, checked));
		const checks = async () =>
			(await factsOf(id)).map((trade) => [trade.id, trade.ruleCheck]);

		const [before, checksBefore] = [
			await getReviewPeriod({ data: review }),
			await checks(),
		];
		await set(id, WITHIN_5);
		const after = await getReviewPeriod({ data: review });

		const frozen = ({ tradeLinks }: typeof before) =>
			countInReview(tradeLinks.map(({ snapshot }) => snapshot));
		expect(before.period?.resultSnapshot?.winRate).not.toBeNull();
		expect(after.period?.resultSnapshot).toEqual(before.period?.resultSnapshot);
		expect(after.tradeLinks).toEqual(before.tradeLinks);
		expect(frozen(after)).toEqual(frozen(before));
		expect(countInReview(after.sources.trades).breakeven).toBeGreaterThan(
			frozen(after).breakeven,
		);
		expect(await checks()).toEqual(checksBefore);
		await set(id, OFF);
	});

	it("keeps the setting when a save does not name it", async () => {
		await accounts.updateAccount({ data: { id: ids[1], name: "Renamed" } });
		const [saved] = await db
			.select({
				within: schema.portfolios.breakevenWithin,
				unit: schema.portfolios.breakevenUnit,
			})
			.from(schema.portfolios)
			.where(orm.eq(schema.portfolios.id, ids[1]));
		expect(saved).toEqual({ within: "5", unit: BreakevenUnit.Amount });
	});
});
