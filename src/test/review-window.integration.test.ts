import { Client, Pool } from "pg";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { ExecutionKind } from "@/lib/position";
import { EMPTY_REVIEW_FIELDS, ReviewKind } from "@/lib/review";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { type DayClock, tradingDay } from "@/lib/trading-day";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as review-positions.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const ALICE = "seed-alice";
const HOUR_MS = 3_600_000;
// New York changes its clock on this day.
const DAY = "2026-03-08";
const NEXT_DAY = "2026-03-09";
const NOON = new Date(`${DAY}T12:00:00Z`);
const LONG_AGO = new Date("2025-06-02T12:00:00Z");
const HISTORY = 60;
/** More rows than one day of this test needs, and far fewer than the history. */
const FEW_ROWS = 20;

const hoursFrom = (at: Date, hours: number) =>
	new Date(at.getTime() + hours * HOUR_MS);

describe.skipIf(!verifyUrl)("the rows that a review reads", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let reviews: typeof import("@/db/reviews");
	let writes: typeof import("@/db/review-writes");
	let portfolioId = 0;

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		reviews = await import("@/db/reviews");
		writes = await import("@/db/review-writes");
	});

	beforeEach(async () => {
		[{ id: portfolioId }] = await db
			.insert(schema.portfolios)
			.values({
				userId: ALICE,
				name: "Review window fixture",
				reviewTimezone: "UTC",
			})
			.returning({ id: schema.portfolios.id });
	});

	afterEach(async () => {
		vi.restoreAllMocks();
		// The links of a review hold its trades, so the reviews go first.
		await db
			.delete(schema.reviewPeriods)
			.where(orm.eq(schema.reviewPeriods.portfolioId, portfolioId));
		await db
			.delete(schema.portfolios)
			.where(orm.eq(schema.portfolios.id, portfolioId));
	});

	const closedAt = (at: Date) => ({
		userId: ALICE,
		portfolioId,
		symbol: "EURUSD",
		side: TradeSide.Long,
		status: TradeStatus.Closed,
		entryDate: at,
		exitDate: at,
		netPnl: "1",
	});
	const addTrades = (dates: Date[]) =>
		db
			.insert(schema.trades)
			.values(dates.map(closedAt))
			.returning({ id: schema.trades.id });
	const addHistory = () =>
		addTrades(
			Array.from({ length: HISTORY }, (_, hour) => hoursFrom(LONG_AGO, hour)),
		);
	const scope = () => ({ portfolioId, kind: ReviewKind.Daily, start: DAY });
	const autosave = () =>
		writes.saveReview(ALICE, {
			...scope(),
			expectedRevision: 0,
			fields: EMPTY_REVIEW_FIELDS,
			complete: false,
		});
	const linkedTrades = async () =>
		(await reviews.readReview(ALICE, scope())).tradeLinks.map(
			(link) => link.tradeId,
		);

	async function mostRowsOfOneQuery(run: () => Promise<unknown>) {
		const spies = [
			vi.spyOn(Pool.prototype, "query"),
			vi.spyOn(Client.prototype, "query"),
		];
		await run();
		const results: unknown[] = await Promise.all(
			spies.flatMap((spy) => spy.mock.results.map(({ value }) => value)),
		);
		const counts = results.flatMap((result) => {
			const rows = (result as { rows?: unknown[] } | undefined)?.rows;
			return rows ? [rows.length] : [];
		});
		expect(counts.length).toBeGreaterThan(0);
		return Math.max(...counts);
	}

	it("does not read or return the history of the account", async () => {
		await addHistory();
		const [{ id }] = await addTrades([NOON]);

		expect(
			await mostRowsOfOneQuery(() => reviews.readReview(ALICE, scope())),
		).toBeLessThan(FEW_ROWS);
		expect(await mostRowsOfOneQuery(autosave)).toBeLessThan(FEW_ROWS);
		expect(await linkedTrades()).toEqual([id]);
	});

	it("finds the trades and cash flows of the day on every clock", async () => {
		const dates = Array.from({ length: 121 }, (_, index) =>
			hoursFrom(NOON, index - 60),
		);
		const saved = await addTrades(dates);
		await db.insert(schema.cashFlows).values(
			dates.map((occurredAt) => ({
				userId: ALICE,
				portfolioId,
				occurredAt,
				amount: "1",
			})),
		);
		const zones = [
			"America/New_York",
			"Pacific/Kiritimati",
			"Pacific/Pago_Pago",
		];
		const clocks: DayClock[] = zones.flatMap((timeZone) =>
			[0, 11, 12, 23].map((dayEndsAt) => ({ timeZone, dayEndsAt })),
		);

		for (const clock of clocks) {
			const sources = await reviews.loadReviewSources(ALICE, portfolioId, {
				periodStart: DAY,
				periodEndExclusive: NEXT_DAY,
				timezoneSnapshot: clock.timeZone,
				dayEndsAtSnapshot: clock.dayEndsAt,
			});
			const onDay = dates.filter((date) => tradingDay(date, clock) === DAY);
			expect(sources.trades.map((trade) => trade.id)).toEqual(
				saved
					.filter((_, index) => onDay.includes(dates[index]))
					.map(({ id }) => id),
			);
			expect(sources.flows.map((flow) => flow.occurredAt)).toEqual(
				onDay.map((date) => date.toISOString()),
			);
		}
	});

	it("finds a position by a partial exit when it opened and closed on other days", async () => {
		const opened = hoursFrom(NOON, -240);
		const closed = hoursFrom(NOON, 240);
		const [{ id }] = await db
			.insert(schema.trades)
			.values({
				...closedAt(closed),
				entryDate: opened,
				executionCount: 3,
			})
			.returning({ id: schema.trades.id });
		await db.insert(schema.tradeExecutions).values(
			[opened, NOON, closed].map((executedAt, sequence) => ({
				userId: ALICE,
				portfolioId,
				tradeId: id,
				kind: sequence ? ExecutionKind.Exit : ExecutionKind.Entry,
				executedAt,
				price: "1",
				quantity: "1",
				realizedPnl: sequence ? "0.5" : null,
				sequence,
			})),
		);

		const { sources } = await reviews.readReview(ALICE, scope());

		expect(sources.trades.map((trade) => trade.id)).toEqual([id]);
		expect(sources.trades[0].fills).toHaveLength(1);
	});

	it("waits for an edit that moves an old trade into the day, then saves with it", async () => {
		const [{ id }] = await addTrades([LONG_AGO]);
		const editor = new Client({ connectionString: verifyUrl });
		await editor.connect();
		try {
			await editor.query("begin");
			const { rows } = await editor.query(
				"update trades set entry_date=$1::timestamp, exit_date=$1::timestamp where id=$2 returning pg_backend_pid() as pid",
				[`${DAY}T12:00:00`, id],
			);
			const saving = autosave();
			await vi.waitFor(
				async () => {
					const blocked = await editor.query(
						"select 1 from pg_stat_activity where $1::int = any(pg_blocking_pids(pid))",
						[rows[0].pid],
					);
					expect(blocked.rowCount).toBe(1);
				},
				{ timeout: 3000 },
			);
			await editor.query("commit");

			expect((await saving).revision).toBe(1);
			expect(await linkedTrades()).toEqual([id]);
		} finally {
			await editor.end();
		}
	});
});
