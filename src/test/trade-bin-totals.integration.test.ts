import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ExecutionKind } from "@/lib/position";
import { EMPTY_REVIEW_FIELDS, ReviewKind } from "@/lib/review";
import { TradeSide } from "@/lib/trade";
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

// Seed facts from scripts/db/seed-accounts.ts: account 1 reviews in America/New_York.
const ALICE = "seed-alice";
const ACCOUNT = 1;
const DAY = "2026-08-05";
const at = (time: string) => `${DAY}T${time}:00.000Z`;
const CHANGING_KEYS = new Set(["now", "exportedAt", "fileName"]);

/** The answer without the moment of the call. */
const stable = (value: unknown) =>
	JSON.parse(
		JSON.stringify(value, (key, item) =>
			CHANGING_KEYS.has(key) ? undefined : item,
		),
	);

describe.skipIf(!process.env.VERIFY_DATABASE_URL)(
	"every read of the journal with a deleted trade",
	() => {
		let fixture: BinFixture;
		let readJournal: (symbol: string) => Promise<Record<string, unknown>>;
		let laterTradeId = 0;
		let ruleId = 0;
		const reviewIds: number[] = [];

		beforeAll(async () => {
			vi.useFakeTimers({
				toFake: ["Date"],
				now: new Date("2026-08-07T12:00Z"),
			});
			fixture = await openBinFixture(session);
			session.userId = ALICE;
			const { db, schema, createTrade } = fixture;
			const later = await createTrade({
				data: {
					portfolioId: ACCOUNT,
					symbol: "BINREADER",
					side: TradeSide.Long,
					entryDate: at("19:00"),
					entryPrice: "10",
					quantity: "1",
					market: "STOCK",
				},
			});
			laterTradeId = later.id;
			const [rule] = await db
				.insert(schema.riskRuleVersions)
				.values({
					userId: ALICE,
					portfolioId: ACCOUNT,
					version: 99,
					rules: { v: 1, maxTradesPerDay: 1 },
					timezone: "America/New_York",
					effectiveFrom: new Date("2026-08-01T00:00Z"),
				})
				.returning({ id: schema.riskRuleVersions.id });
			ruleId = rule.id;
			readJournal = await loadReads();
		});
		afterAll(async () => {
			const { db, schema, orm } = fixture;
			if (reviewIds.length)
				await db
					.delete(schema.reviewPeriods)
					.where(orm.inArray(schema.reviewPeriods.id, reviewIds));
			await db
				.delete(schema.riskRuleVersions)
				.where(orm.eq(schema.riskRuleVersions.id, ruleId));
			await db
				.delete(schema.trades)
				.where(orm.eq(schema.trades.id, laterTradeId));
			await fixture.close();
			vi.useRealTimers();
		});

		async function loadReads() {
			const list = await import("@/server/getTrades");
			const home = await import("@/server/homeActions");
			const calendar = await import("@/server/calendarActions");
			const { getAnalytics } = await import("@/server/getAnalytics");
			const { getAdvancedAnalytics } = await import(
				"@/server/getAdvancedAnalytics"
			);
			const insights = await import("@/server/getInsights");
			const reviews = await import("@/server/reviewActions");
			const preferences = await import("@/server/reviewPreferenceActions");
			const queue = await import("@/server/reviewQueueActions");
			const catchUp = await import("@/server/catchUpActions");
			const rules = await import("@/server/riskRuleActions");
			const strategies = await import("@/server/strategyActions");
			const { getTags } = await import("@/server/tagActions");
			const accounts = await import("@/server/portfolioActions");
			const { getOpenRisk } = await import("@/server/tradeRiskActions");
			const { getGroupSuggestions } = await import("@/server/positionActions");
			const { getOnboarding } = await import("@/server/onboardingActions");
			const { findTrades } = await import("@/server/findActions");
			const exports = await import("@/server/exportActions");
			const { loadAccountBalances } = await import("@/db/account-balances");
			const { loadBalanceAtEntry } = await import("@/db/balance-at-entry");

			const one = { portfolioId: ACCOUNT, timeZone: "America/New_York" };
			const month = {
				...one,
				year: 2026,
				month: 7,
				from: "2026-08-01",
				to: "2026-09-01",
			};
			const group = {
				...one,
				portfolioId: { currency: "USD", ids: [1, 2] },
				dateFrom: "2026-08-01",
				dateTo: "2026-08-31",
			};
			const clock = { timeZone: "UTC", dayEndsAt: 0 };
			return async (symbol: string) => {
				const reads: Record<string, () => unknown> = {
					trades: () => list.getTrades({ data: { ...one, page: 1 } }),
					tradesOfAllAccounts: () =>
						list.getTrades({ data: { ...group, page: 1 } }),
					tradeIds: () => list.getTradeIds({ data: one }),
					tradeCounts: () =>
						list.getTradeCounts({
							data: { filters: [one, { ...one, symbol }, group] },
						}),
					homeToday: () => home.getHomeToday({ data: one }),
					homeTodays: () => home.getHomeTodays({ data: group }),
					openPositions: () => home.getOpenPositions({ data: one }),
					reviewFocus: () => home.getReviewFocus({ data: one }),
					homeTrades: () => home.getHomeTrades({ data: one }),
					calendar: () => calendar.getCalendarData({ data: month }),
					calendarRuleBreaks: () =>
						calendar.getCalendarRuleBreaks({ data: month }),
					weekend: () => calendar.getHasWeekendTrades({ data: one }),
					dailyResults: () =>
						calendar.getDailyResults({ data: { ...one, to: "2026-09-01" } }),
					analytics: () => getAnalytics({ data: one }),
					analyticsOfAllAccounts: () => getAnalytics({ data: group }),
					advancedAnalytics: () => getAdvancedAnalytics({ data: one }),
					insights: () => insights.getPerformanceInsights({ data: one }),
					habits: () => insights.getHabitInsights({ data: one }),
					reviewOfDay: () =>
						reviews.getReviewPeriod({
							data: {
								portfolioId: ACCOUNT,
								kind: ReviewKind.Daily,
								start: DAY,
							},
						}),
					reviewOfWeek: () =>
						reviews.getReviewPeriod({
							data: {
								portfolioId: ACCOUNT,
								kind: ReviewKind.Weekly,
								start: "2026-08-03",
							},
						}),
					reviewList: () =>
						reviews.getReviewList({
							data: {
								portfolioId: ACCOUNT,
								kind: ReviewKind.Daily,
								from: "2026-08-01",
								to: "2026-08-31",
							},
						}),
					dayChange: () =>
						preferences.getDayChangePreview({
							data: {
								portfolioId: ACCOUNT,
								account: clock,
								from: clock,
								to: { timeZone: "Asia/Tokyo", dayEndsAt: 0 },
							},
						}),
					queueCount: () => queue.getReviewQueueCount({ data: one }),
					queue: () => queue.getReviewQueue({ data: { portfolioId: ACCOUNT } }),
					queueOfOpenTrades: () =>
						queue.getReviewQueue({
							data: { portfolioId: ACCOUNT, openTrades: true },
						}),
					ruleContext: () =>
						rules.getRuleContext({
							data: { portfolioId: ACCOUNT, entryDate: at("20:00") },
						}),
					ruleToday: () =>
						rules.getRuleToday({ data: { portfolioId: ACCOUNT } }),
					ruleCompliance: () => rules.getRuleCompliance({ data: one }),
					ruleInsights: () => rules.getRuleInsights({ data: one }),
					strategies: () => strategies.getStrategies(),
					strategyPerformance: () =>
						strategies.getStrategyPerformance({
							data: { ...one, strategyId: 1 },
						}),
					tags: () => getTags(),
					accounts: () => accounts.getAccounts(),
					openRisk: () => getOpenRisk({ data: { portfolioId: ACCOUNT } }),
					groupSuggestions: () =>
						getGroupSuggestions({ data: { portfolioId: ACCOUNT } }),
					onboarding: () => getOnboarding(),
					find: () =>
						findTrades({ data: { portfolioId: ACCOUNT, text: symbol } }),
					csv: () => exports.exportTradesCsv({ data: one }),
					archive: () => exports.exportArchive(),
					balances: async () => [...(await loadAccountBalances(ALICE))],
					balanceAtEntry: () => loadBalanceAtEntry(ALICE, laterTradeId),
					catchUp: () =>
						catchUp.getCatchUpCard({ data: { portfolioId: ACCOUNT, id: 1 } }),
				};
				const entries: [string, unknown][] = [];
				// One at a time, so a failure names its read.
				for (const [name, run] of Object.entries(reads))
					entries.push([name, stable((await run()) ?? null)]);
				return Object.fromEntries(entries);
			};
		}

		/** What the page of the trade shows. */
		async function readPage(id: number) {
			const list = await import("@/server/getTrades");
			const { getTradeReviewAnnotation } = await import(
				"@/server/tradeReviewActions"
			);
			const { getPlaybookCheck } = await import(
				"@/server/playbookCheckActions"
			);
			const { getPositionExecutions } = await import(
				"@/server/positionActions"
			);
			const { getTradeRuleCheckNow } = await import("@/server/riskRuleActions");
			const data = { portfolioId: ACCOUNT, id };
			return stable({
				trade: await list.getTradeById({ data }),
				annotation: await getTradeReviewAnnotation({ data }),
				playbook: await getPlaybookCheck({ data }),
				fills: await getPositionExecutions({ data: { tradeId: id } }),
				rules: await getTradeRuleCheckNow({
					data: { portfolioId: ACCOUNT, tradeId: id },
				}),
			});
		}

		async function fullTrade(symbol: string, isOpen: boolean) {
			const { db, schema, orm, createTrade } = fixture;
			const { id } = await createTrade({
				data: {
					portfolioId: ACCOUNT,
					symbol,
					side: TradeSide.Long,
					entryDate: at("14:00"),
					entryPrice: "100",
					quantity: "2",
					initialStopPrice: "95",
					targetPrice: "120",
					market: "STOCK",
					notes: "Held to the plan.",
					setupId: 1,
				},
			});
			const positions = await import("@/server/positionActions");
			const revision = async () =>
				(await fixture.read(id))?.editRevision as number;
			await positions.addExecution({
				data: {
					tradeId: id,
					expectedRevision: await revision(),
					kind: ExecutionKind.Exit,
					executedAt: at("15:00"),
					quantity: isOpen ? "1" : "2",
					price: "110",
				},
			});
			await db
				.update(schema.trades)
				.set({ screenshots: [`https://files.test/${id}.png`] })
				.where(orm.eq(schema.trades.id, id));
			const [tag] = await db
				.select({ id: schema.tags.id })
				.from(schema.tags)
				.where(orm.eq(schema.tags.userId, ALICE))
				.limit(1);
			await db.insert(schema.tradeTags).values({ tradeId: id, tagId: tag.id });
			return id;
		}

		/** The reads whose answer changed. */
		const changed = (
			before: Record<string, unknown>,
			after: Record<string, unknown>,
		) =>
			Object.keys(before).filter(
				(name) => JSON.stringify(before[name]) !== JSON.stringify(after[name]),
			);

		it.each([
			["a closed trade", "BINCLOSED", false],
			["an open trade", "BINOPEN", true],
		])(
			"counts %s nowhere, and a restore gives the same answers back",
			async (_name, symbol, isOpen) => {
				const { db, schema, orm, remove, restore } = fixture;
				const id = await fullTrade(symbol, isOpen);
				const stored = await fixture.read(id);
				const before = await readJournal(symbol);
				const page = await readPage(id);
				expect(page.trade.notes).toBe("Held to the plan.");

				await remove(id);
				const inBin = await readJournal(symbol);
				const list = await import("@/server/getTrades");
				expect(
					await list.getTradeById({ data: { portfolioId: ACCOUNT, id } }),
				).toBeFalsy();

				await restore(id);
				expect(await readJournal(symbol)).toEqual(before);
				expect(await readPage(id)).toEqual(page);
				expect(await fixture.read(id)).toEqual(stored);

				// The reference: the same journal after the row is really gone.
				await db.delete(schema.trades).where(orm.eq(schema.trades.id, id));
				expect(inBin).toEqual(await readJournal(symbol));
				// The trade was in each of these answers before, so the comparison is not empty.
				expect(changed(before, inBin)).toEqual(
					expect.arrayContaining([
						"trades",
						"tradesOfAllAccounts",
						"tradeIds",
						"tradeCounts",
						"calendar",
						"calendarRuleBreaks",
						"dailyResults",
						"analytics",
						"analyticsOfAllAccounts",
						"advancedAnalytics",
						"reviewOfDay",
						"reviewOfWeek",
						"reviewList",
						"dayChange",
						"ruleContext",
						"ruleCompliance",
						"accounts",
						"find",
						"csv",
						"archive",
						"balances",
						"balanceAtEntry",
						...(isOpen
							? ["openPositions", "homeToday", "openRisk", "queueOfOpenTrades"]
							: [
									"homeTrades",
									"insights",
									"habits",
									"queue",
									"queueCount",
									"strategyPerformance",
								]),
					]),
				);
			},
		);

		it("leaves a saved review as it was when a later trade goes to the bin", async () => {
			const { db, schema, orm, remove } = fixture;
			const reviews = await import("@/server/reviewActions");
			const scope = {
				portfolioId: ACCOUNT,
				kind: ReviewKind.Daily,
				start: DAY,
			};
			const readDay = () => reviews.getReviewPeriod({ data: scope });
			const { revision } = await readDay();
			await reviews.saveReviewPeriod({
				data: {
					...scope,
					expectedRevision: revision,
					complete: true,
					fields: EMPTY_REVIEW_FIELDS,
				},
			});
			const [saved] = await db
				.select({ id: schema.reviewPeriods.id })
				.from(schema.reviewPeriods)
				.where(
					orm.and(
						orm.eq(schema.reviewPeriods.portfolioId, ACCOUNT),
						orm.eq(schema.reviewPeriods.periodStart, DAY),
					),
				);
			reviewIds.push(saved.id);
			const before = stable(await readDay());
			const id = await fullTrade("BINLATER", false);
			expect(stable(await readDay())).not.toEqual(before);

			await remove(id);
			expect(stable(await readDay())).toEqual(before);
			await db.delete(schema.trades).where(orm.eq(schema.trades.id, id));
		});
	},
);
