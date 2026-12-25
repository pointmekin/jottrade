import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { calculateRealizedR } from "@/lib/trade-risk";
import type { InitialRiskSnapshot } from "@/lib/trade-risk-schema";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as home.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const DAY = 86_400_000;
const START = Date.UTC(2026, 2, 2, 10);

const snapshot = (value: object) => value as InitialRiskSnapshot;
const SNAPSHOTS = [
	snapshot({ accountCurrency: "USD" }),
	snapshot({ accountCurrency: "EUR" }),
	snapshot({ accountCurrency: null }),
	snapshot({}),
	null,
];
const RISKS = ["50", "0", null];
const RESULTS = ["100", "-25.5", null];
const NOTES = ["First.", null, "  ", "Last."];

describe.skipIf(!verifyUrl)("the narrow history of an account", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let portfolioId = 0;

	const readRows = () =>
		db
			.select()
			.from(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, portfolioId))
			.orderBy(schema.trades.id);
	const scope = () => ({ portfolioId, timeZone: "UTC", dayEndsAt: 0 });

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		session.userId = ALICE;
		[{ id: portfolioId }] = await db
			.insert(schema.portfolios)
			.values({ userId: ALICE, name: "History fixture", currency: "USD" })
			.returning({ id: schema.portfolios.id });
		const plans = SNAPSHOTS.flatMap((initialRiskSnapshot) =>
			RISKS.flatMap((initialRiskAmount) =>
				RESULTS.map((netPnl) => ({
					initialRiskSnapshot,
					initialRiskAmount,
					netPnl,
				})),
			),
		);
		await db.insert(schema.trades).values(
			plans.map((plan, index) => ({
				...plan,
				userId: ALICE,
				portfolioId,
				symbol: "HISTORY",
				side: TradeSide.Long,
				status: TradeStatus.Closed,
				entryDate: new Date(START + index * DAY),
				exitDate: new Date(START + index * DAY + 1),
				notes: NOTES[index % NOTES.length],
			})),
		);
	});

	afterAll(async () => {
		if (!db || !portfolioId) return;
		await db
			.delete(schema.trades)
			.where(orm.eq(schema.trades.portfolioId, portfolioId));
		await db
			.delete(schema.portfolios)
			.where(orm.eq(schema.portfolios.id, portfolioId));
	});

	it("gives the realized R of the whole row", async () => {
		const { loadClosedScope } = await import("@/db/closed-scope");
		const { closed } = await loadClosedScope(ALICE, scope());
		const rows = await readRows();
		const expected = rows.map((row) => [
			row.id,
			calculateRealizedR(
				{ ...row, netPnl: String(Number(row.netPnl ?? 0)) },
				"USD",
			),
		]);
		expect(closed.map(({ id, r }) => [id, r])).toEqual(
			expect.arrayContaining(expected),
		);
		expect(closed).toHaveLength(rows.length);
		expect(expected.filter(([, r]) => r !== null)).toHaveLength(3);
	});

	it("shows the notes of the listed trades and of each day", async () => {
		const { getHomeTrades } = await import("@/server/homeActions");
		const { getPerformanceInsights } = await import("@/server/getInsights");
		const rows = await readRows();
		const noteOf = new Map(rows.map(({ id, notes }) => [id, notes]));
		const home = await getHomeTrades({ data: scope() });
		const { best, worst } = await getPerformanceInsights({ data: scope() });
		const listed = [...home.latest, ...best, ...worst];
		expect(listed).toHaveLength(15);
		for (const { id, notes } of listed) expect(notes).toBe(noteOf.get(id));
		expect(home.days.map(({ firstNote }) => firstNote)).toEqual(
			rows.map(({ notes }) => notes?.trim() || null),
		);

		const dateFrom = rows[8].exitDate?.toISOString();
		const later = await getHomeTrades({ data: { ...scope(), dateFrom } });
		expect(later.days).toEqual(home.days.slice(8));
		const dateTo = rows[20].exitDate?.toISOString();
		const between = await getHomeTrades({
			data: { ...scope(), dateFrom, dateTo },
		});
		expect(between.days).toEqual(home.days.slice(8, 21));
	});
});
