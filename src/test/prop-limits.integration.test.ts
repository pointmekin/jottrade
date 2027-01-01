import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AccountKind } from "@/lib/account";
import {
	FIXED_LIMIT,
	OverallLimitKind,
	OverallLimitStop,
} from "@/lib/overall-limit";
import { plannedTradeSchema } from "@/lib/planned-trade";
import { lowestBalance, overallFacts, overallRoom } from "@/lib/prop-limits";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { UTC_DAY } from "@/lib/trading-day";
import { checkTarget } from "../../scripts/db/target";
import { askServer } from "./ai-request";

// `npm run verify` sets VERIFY_DATABASE_URL to a fresh, seeded jottrade_test_*
// database and DATABASE_URL to the same value.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const BOB = "seed-bob";
const ALICE_ACCOUNT = 1;

describe.skipIf(!verifyUrl)("prop challenge limits", () => {
	beforeAll(() => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (
			!target.ok ||
			!target.database.startsWith("jottrade_test_") ||
			process.env.DATABASE_URL !== verifyUrl
		)
			throw new Error(
				"These tests need a disposable jottrade_test_* database.",
			);
	});

	it("shows and changes the prop limits of an account only for its owner", async () => {
		const accounts = await import("@/server/portfolioActions");
		const { getHomeToday } = await import("@/server/homeActions");
		const { exportArchive } = await import("@/server/exportActions");
		const limits = {
			startingBalance: "98765.43",
			overallLossLimit: "9876.54",
			profitTarget: "7654.32",
		};
		const none = {
			startingBalance: null,
			overallLossLimit: null,
			profitTarget: null,
		};
		const data = { id: ALICE_ACCOUNT, ...limits };
		const today = { data: { portfolioId: ALICE_ACCOUNT, timeZone: "UTC" } };
		const own = async () =>
			(await accounts.getAccounts()).find(({ id }) => id === ALICE_ACCOUNT);
		session.userId = ALICE;
		expect(await own()).toMatchObject(none);
		expect((await getHomeToday(today)).overall).toBeNull();
		await accounts.updateAccount({ data });
		try {
			expect(await own()).toMatchObject(limits);
			expect((await getHomeToday(today)).overall).toMatchObject({
				startingBalance: 98765.43,
				lossLimit: 9876.54,
				profitTarget: 7654.32,
			});
			// An installed app from before the limits does not send them.
			await accounts.updateAccount({
				data: { id: ALICE_ACCOUNT, name: "Main USD" },
			});
			expect(await own()).toMatchObject(limits);
			const { json } = await exportArchive();
			for (const [key, value] of Object.entries(limits))
				expect(json).toContain(`"${key}":"${value}"`);

			session.userId = BOB;
			await expect(accounts.updateAccount({ data })).rejects.toThrow(
				"Account not found.",
			);
			await expect(getHomeToday(today)).rejects.toThrow("Account not found.");
			expect(JSON.stringify(await accounts.getAccounts())).not.toContain(
				limits.startingBalance,
			);
			expect((await exportArchive()).json).not.toContain(
				limits.startingBalance,
			);
		} finally {
			session.userId = ALICE;
			await accounts.updateAccount({
				data: {
					id: ALICE_ACCOUNT,
					startingBalance: "",
					overallLossLimit: "",
					profitTarget: "",
				},
			});
		}
		expect(await own()).toMatchObject(none);
		await expect(
			accounts.updateAccount({
				data: {
					id: ALICE_ACCOUNT,
					startingBalance: "1",
					overallLossLimit: "2",
				},
			}),
		).rejects.toThrow("not more than the starting balance");
	});

	it("keeps the room of each seed account with a fixed limit, as the old rule had it", async () => {
		const { db } = await import("@/db");
		const { portfolios } = await import("@/db/schema");
		const { loadRuleHistory } = await import("@/db/risk-rule-compliance");
		const { cashRealizations } = await import("@/lib/analytics");
		const { roundCents } = await import("@/lib/currency");
		const rows = await db.select().from(portfolios);
		let compared = 0;
		for (const account of rows) {
			expect(account).toMatchObject(FIXED_LIMIT);
			const { trades } = await loadRuleHistory(account.userId, account.id);
			const facts = overallFacts(
				{
					...account,
					startingBalance: "1000000",
					overallLossLimit: "900000",
				},
				trades,
				{ clock: UTC_DAY, now: new Date() },
			);
			if (!facts) throw new Error("The account has limits.");
			// The rule from before the limit could move.
			const result = roundCents(
				trades
					.flatMap((trade) =>
						cashRealizations({ ...trade, netPnl: trade.netPnl ?? 0 }),
					)
					.reduce((total, { amount }) => total + amount, 0),
			);
			expect(facts.result).toBe(result);
			expect(overallRoom({ ...facts, missingCount: 0 })).toEqual({
				kind: "room",
				room: roundCents(900_000 + result),
			});
			if (trades.length) compared += 1;
		}
		expect(compared).toBeGreaterThan(3);
	});

	describe("that move up at the end of each day", () => {
		const TIME_ZONE = "Asia/Bangkok";
		const moving = {
			startingBalance: "50000",
			overallLossLimit: "2000",
			overallLimitKind: OverallLimitKind.Trailing,
			overallLimitStop: OverallLimitStop.Balance,
			overallLimitStopBalance: "49500",
		};
		let id = 0;
		const roomNow = async () => {
			const { getHomeToday, getHomeTodays } = await import(
				"@/server/homeActions"
			);
			const { overall } = await getHomeToday({
				data: { portfolioId: id, timeZone: "UTC" },
			});
			const [together] = await getHomeTodays({
				data: { portfolioId: { currency: "USD", ids: [id] }, timeZone: "UTC" },
			});
			expect(together.today.overall).toEqual(overall);
			if (!overall) throw new Error("The account has limits.");
			return { room: overallRoom(overall), lowest: lowestBalance(overall) };
		};

		beforeAll(async () => {
			const accounts = await import("@/server/portfolioActions");
			session.userId = ALICE;
			const created = await accounts.createAccount({
				data: {
					name: "Trailing test",
					description: "",
					kind: AccountKind.Real,
					currency: "USD",
					timeZone: TIME_ZONE,
					...moving,
				},
			});
			expect(created).toMatchObject({ ...moving, reviewTimezone: TIME_ZONE });
			id = created.id;
		});
		afterAll(async () => {
			const { db } = await import("@/db");
			const { portfolios } = await import("@/db/schema");
			if (id) await db.delete(portfolios).where(eq(portfolios.id, id));
		});

		it("give one room on Home, in All accounts, in the AI tools and for the size", async () => {
			const { db } = await import("@/db");
			const { trades } = await import("@/db/schema");
			const closed = (exit: string, netPnl: string) => ({
				userId: ALICE,
				portfolioId: id,
				symbol: "XAUUSD",
				side: TradeSide.Long,
				status: TradeStatus.Closed,
				entryDate: new Date(exit),
				exitDate: new Date(exit),
				netPnl,
			});
			expect(await roomNow()).toMatchObject({
				room: { room: 2_000 },
				lowest: { balance: 48_000, day: null },
			});
			await db
				.insert(trades)
				.values([
					closed("2026-02-02T05:00:00Z", "1000"),
					closed("2026-02-03T05:00:00Z", "-600"),
				]);
			expect(await roomNow()).toMatchObject({
				room: { room: 1_400 },
				lowest: { balance: 49_000, day: "2026-02-02" },
			});
			// An older trade that comes later moves the same limit, up to the balance where it stops.
			const [late] = await db
				.insert(trades)
				.values(closed("2026-02-01T05:00:00Z", "700"))
				.returning({ id: trades.id });
			expect(await roomNow()).toMatchObject({
				room: { room: 1_600 },
				lowest: { balance: 49_500, day: "2026-02-02", isStopped: true },
			});

			const { checkPlannedTrade } = await import("@/db/planned-trade");
			const plan = plannedTradeSchema.parse({
				symbol: "XAUUSD",
				side: TradeSide.Long,
				entryPrice: "4000",
				quantity: "1",
				initialStopPrice: "3990",
			});
			const size = async () =>
				(await checkPlannedTrade(ALICE, id, plan)).suggestedSize;
			// One lot risks $1,000, and the limit breaks at the room itself.
			expect(await size()).toEqual({ size: "1.59" });
			await db.delete(trades).where(eq(trades.id, late.id));
			expect(await size()).toEqual({ size: "1.39" });
			expect(await roomNow()).toMatchObject({ room: { room: 1_400 } });

			const { createConnection } = await import("@/ai/connections");
			const { aiConnections } = await import("@/db/schema");
			const facts = { userId: ALICE, timeZone: "UTC", readsNotes: false };
			const connection = {
				...facts,
				id: await createConnection({
					...facts,
					clientId: "trailing-test",
					name: "Trailing test",
					accountIds: [id],
				}),
			};
			const { content } = await askServer(connection, "tools/call", {
				name: "get_today",
				arguments: {},
			});
			await db.delete(aiConnections).where(eq(aiConnections.id, connection.id));
			const answer = JSON.parse(content[0].text);
			expect(answer.limits.overallLoss).toMatchObject({
				limit: 2_000,
				left: 1_400,
				lowestBalanceAllowed: 49_000,
				fromDayEnd: "2026-02-02",
			});
		});

		it("follow the time zone and the end of the day of the account", async () => {
			const { saveReviewPreferences } = await import("@/db/review-preferences");
			const save = (timezone: string, dayEndsAt: number) =>
				saveReviewPreferences(ALICE, {
					portfolioId: id,
					timezone,
					weekStartsOn: 1,
					dayEndsAt,
				});
			const { db } = await import("@/db");
			const { trades } = await import("@/db/schema");
			await db.insert(trades).values({
				userId: ALICE,
				portfolioId: id,
				symbol: "XAUUSD",
				side: TradeSide.Long,
				status: TradeStatus.Closed,
				entryDate: new Date("2026-02-02T18:00:00Z"),
				exitDate: new Date("2026-02-02T18:00:00Z"),
				netPnl: "-300",
			});
			// 18:00 in UTC is 01:00 on the next day in Bangkok.
			expect((await roomNow()).lowest?.balance).toBe(49_000);
			await save("UTC", 0);
			expect((await roomNow()).lowest?.balance).toBe(48_700);
			await save(TIME_ZONE, 5);
			expect((await roomNow()).lowest?.balance).toBe(48_700);
			await save(TIME_ZONE, 0);
			expect((await roomNow()).lowest?.balance).toBe(49_000);
		});

		it("are in the full archive, only for the owner, and stay without the new fields", async () => {
			const accounts = await import("@/server/portfolioActions");
			const { exportArchive } = await import("@/server/exportActions");
			const own = async () =>
				(await accounts.getAccounts()).find((account) => account.id === id);
			session.userId = ALICE;
			const { json } = await exportArchive();
			expect(json).toContain('"overallLimitKind":"TRAILING"');
			expect(json).toContain('"overallLimitStopBalance":"49500"');

			session.userId = BOB;
			await expect(
				accounts.updateAccount({
					data: { id, overallLossLimit: "2000", ...FIXED_LIMIT },
				}),
			).rejects.toThrow("Account not found.");
			expect(JSON.stringify(await accounts.getAccounts())).not.toContain(
				"49500",
			);
			expect((await exportArchive()).json).not.toContain("49500");

			session.userId = ALICE;
			// An installed app from before this setting.
			await accounts.updateAccount({
				data: { id, startingBalance: "50000", overallLossLimit: "2000" },
			});
			expect(await own()).toMatchObject(moving);
			await expect(
				accounts.updateAccount({
					data: { id, ...moving, overallLimitStop: "" },
				}),
			).rejects.toThrow("Choose where the limit stops.");
			await expect(
				accounts.updateAccount({
					data: { id, startingBalance: "100000", overallLossLimit: "5000" },
				}),
			).rejects.toThrow("above the starting balance minus the limit");
			// A stop without its kind is not stored, so it cannot excuse the saved one.
			await expect(
				accounts.updateAccount({
					data: {
						id,
						startingBalance: "100000",
						overallLimitStop: OverallLimitStop.Never,
					},
				}),
			).rejects.toThrow("above the starting balance minus the limit");
			await accounts.updateAccount({ data: { id, overallLossLimit: "" } });
			expect(await own()).toMatchObject(FIXED_LIMIT);
			await accounts.updateAccount({
				data: { id, ...moving, timeZone: "America/New_York" },
			});
			expect(await own()).toMatchObject({
				...moving,
				reviewTimezone: TIME_ZONE,
			});
			// An account from before the setting, without a zone, gets the one of the device.
			const { db } = await import("@/db");
			const { portfolios } = await import("@/db/schema");
			await db
				.update(portfolios)
				.set({ reviewTimezone: null })
				.where(eq(portfolios.id, id));
			await accounts.updateAccount({
				data: { id, ...moving, timeZone: "America/New_York" },
			});
			expect((await own())?.reviewTimezone).toBe("America/New_York");
		});
	});
});
