import { describe, expect, it } from "vitest";
import { mergeCurves, summarizeAccounts } from "@/lib/account-totals";
import { TradeStatus } from "@/lib/trade";
import { UTC_DAY } from "@/lib/trading-day";
import { counted } from "./trade-fixtures";

const NEW_YORK = { timeZone: "America/New_York", dayEndsAt: 17 };
const ALL_TIME = { from: null, to: null };

const account = (
	trades: [exit: string, netPnl: number][],
	deposit: number,
	clock = UTC_DAY,
) => ({
	history: {
		trades: trades.map(([exit, netPnl]) => ({
			status: TradeStatus.Closed,
			entryDate: new Date(exit),
			exitDate: new Date(exit),
			...counted(netPnl),
		})),
		cashFlows: [
			{ occurredAt: new Date("2026-03-01T00:00:00Z"), amount: deposit },
		],
	},
	matching: undefined,
	range: ALL_TIME,
	clock,
});

describe("several accounts in one summary", () => {
	const first = account(
		[
			["2026-03-02T10:00:00Z", 100],
			["2026-03-04T10:00:00Z", -60],
		],
		1000,
	);
	// 22:30 UTC is after 17:00 in New York, so this trade counts on 4 March.
	const second = account([["2026-03-03T22:30:00Z", -40]], 500, NEW_YORK);

	it("adds money and counts, and takes the rates from all trades", () => {
		const { stats } = summarizeAccounts([first, second]);
		expect(stats).toMatchObject({
			totalPnL: 0,
			totalTrades: 3,
			totalBalance: 1500,
			winRate: expect.closeTo(100 / 3),
			profitFactor: 1,
		});
	});

	it("adds the lines on the day of each account", () => {
		const { resultCurve } = summarizeAccounts([first, second]);
		const resultOn = Object.fromEntries(
			resultCurve.map(({ date, performance }) => [date, performance]),
		);
		expect(resultOn["2026-03-02"]).toBe(100);
		expect(resultOn["2026-03-03"] ?? 100).toBe(100);
		expect(resultOn["2026-03-04"]).toBe(0);
	});

	it("is the summary of the account itself when only one counts", () => {
		expect(summarizeAccounts([first]).stats.totalPnL).toBe(40);
	});

	it("is zero without an account", () => {
		const { stats, equityCurve } = summarizeAccounts([]);
		expect(stats).toMatchObject({ totalPnL: 0, totalTrades: 0 });
		expect(equityCurve).toEqual([]);
	});

	it("keeps the last value of an account that has no point on a day", () => {
		const point = (date: string, performance: number) => ({
			date,
			balance: 100 + performance,
			performance,
		});
		expect(
			mergeCurves([
				{
					opening: 100,
					points: [point("2026-03-01", 0.1), point("2026-03-03", 0.3)],
				},
				{ opening: 100, points: [point("2026-03-02", 0.2)] },
			]).map(({ performance }) => performance),
		).toEqual([0.1, 0.3, 0.5]);
	});
});
