import { describe, expect, it } from "vitest";
import { type EquityPoint, summarizeTrades } from "@/lib/analytics";
import {
	computeAccountReturn,
	computeAvgHoldTime,
	computeMaxDrawdown,
	computePayoffRatio,
	computeSharpe,
	MIN_SHARPE_DAYS,
} from "@/lib/risk-metrics";
import { TradeStatus } from "@/lib/trade";
import { closedTrade } from "./trade-fixtures";

const point = (
	date: string,
	balance: number,
	performance: number,
): EquityPoint => ({ date, balance, performance });

/** Consecutive weekday points from Monday 2025-01-06, with no cash flows. */
function weekdayCurve(openingBalance: number, dailyPnls: number[]) {
	const curve = [point("2025-01-03", openingBalance, 0)];
	const day = new Date("2025-01-06T00:00:00Z");
	let performance = 0;
	for (const pnl of dailyPnls) {
		performance += pnl;
		curve.push(
			point(
				day.toISOString().slice(0, 10),
				openingBalance + performance,
				performance,
			),
		);
		day.setUTCDate(day.getUTCDate() + (day.getUTCDay() === 5 ? 3 : 1));
	}
	return curve;
}

function annualizedSharpe(returns: number[], daysPerYear = 252): number {
	const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
	const variance =
		returns.reduce((acc, r) => acc + (r - mean) ** 2, 0) / (returns.length - 1);
	return (mean / Math.sqrt(variance)) * Math.sqrt(daysPerYear);
}

describe("computeSharpe", () => {
	it("is unavailable, not zero, for a single day", () => {
		expect(computeSharpe(weekdayCurve(10000, [100]))).toEqual({
			value: null,
			days: 1,
		});
	});

	it("is unavailable below the minimum sample and reports the day count", () => {
		const pnls = Array.from({ length: MIN_SHARPE_DAYS - 1 }, (_, i) =>
			i % 2 ? -50 : 100,
		);
		expect(computeSharpe(weekdayCurve(10000, pnls))).toEqual({
			value: null,
			days: MIN_SHARPE_DAYS - 1,
		});
	});

	it("annualizes daily returns on the capital at the start of each day", () => {
		const pnls = Array.from({ length: 24 }, (_, i) => (i % 3 ? 120 : -80));
		const returns: number[] = [];
		let capital = 10000;
		for (const pnl of pnls) {
			returns.push(pnl / capital);
			capital += pnl;
		}

		const result = computeSharpe(weekdayCurve(10000, pnls));

		expect(result.days).toBe(24);
		expect(result.value).toBeCloseTo(annualizedSharpe(returns), 10);
	});

	it("does not change when P&L and capital scale together", () => {
		const pnls = Array.from({ length: 24 }, (_, i) => (i % 3 ? 120 : -80));
		const small = computeSharpe(weekdayCurve(10000, pnls)).value;
		const large = computeSharpe(
			weekdayCurve(
				100000,
				pnls.map((pnl) => pnl * 10),
			),
		).value;
		expect(large).toBeCloseTo(small as number, 10);
	});

	it("counts idle weekdays as zero-return days and skips idle weekends", () => {
		const result = computeSharpe([
			point("2025-01-05", 10000, 0),
			point("2025-01-06", 10100, 100),
			point("2025-01-13", 10050, 50),
		]);
		expect(result.days).toBe(6);
	});

	it("counts idle weekdays after the last active day up to the window end", () => {
		const curve = [
			point("2025-01-05", 10000, 0),
			point("2025-01-06", 10100, 100),
		];
		expect(computeSharpe(curve).days).toBe(1);
		expect(computeSharpe(curve, "2025-01-12").days).toBe(5);
		expect(computeSharpe(curve, "2025-01-06").days).toBe(1);
		expect(computeSharpe(curve, "2025-01-01").days).toBe(1);
	});

	it("does not extend to the window end without positive capital", () => {
		const curve = [point("2025-01-05", 100, 0), point("2025-01-06", 0, -100)];
		expect(computeSharpe(curve, "2025-01-10").days).toBe(1);
	});

	it("excludes days without positive capital", () => {
		const result = computeSharpe([
			point("2024-12-31", 0, 0),
			point("2025-01-01", -100, -100),
			point("2025-01-02", -50, -50),
		]);
		expect(result.days).toBe(0);
	});

	it("uses a same-day deposit as capital for that day", () => {
		const result = computeSharpe([
			point("2024-12-31", 0, 0),
			point("2025-01-01", 5100, 100),
		]);
		expect(result.days).toBe(1);
	});

	it("is unavailable when every return is equal", () => {
		const result = computeSharpe(
			weekdayCurve(10000, Array(MIN_SHARPE_DAYS).fill(0)),
		);
		expect(result).toEqual({ value: null, days: MIN_SHARPE_DAYS });
	});
});

describe("computeSharpe: days in a year", () => {
	const PNLS = Array.from({ length: MIN_SHARPE_DAYS }, (_, i) =>
		i % 3 ? 40 : -50,
	);
	const DEPOSIT = [
		{ occurredAt: new Date("2025-01-01T00:00:00Z"), amount: 10000 },
	];
	const returnsOf = (pnls: number[]) => {
		let balance = 10000;
		return pnls.map((pnl) => {
			const dailyReturn = pnl / balance;
			balance += pnl;
			return dailyReturn;
		});
	};
	/** One trade each day from Monday 2025-01-06, closed at 20:00 UTC. */
	const trades = (isDay: (weekday: number) => boolean) => {
		const day = new Date("2025-01-06T20:00:00Z");
		return PNLS.map((pnl) => {
			while (!isDay(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
			const at = day.toISOString();
			day.setUTCDate(day.getUTCDate() + 1);
			return closedTrade(at, at, pnl);
		});
	};
	const isWeekday = (weekday: number) => weekday > 0 && weekday < 6;

	it("uses 252 days without a result on a weekend day", () => {
		const { equityCurve } = summarizeTrades(trades(isWeekday), DEPOSIT);
		expect(computeSharpe(equityCurve).value).toBeCloseTo(
			annualizedSharpe([0, 0, 0, ...returnsOf(PNLS)], 252),
			6,
		);
	});

	it("uses 365 days with results on weekend days", () => {
		const { equityCurve } = summarizeTrades(
			trades(() => true),
			DEPOSIT,
		);
		expect(computeSharpe(equityCurve).value).toBeCloseTo(
			annualizedSharpe([0, 0, 0, ...returnsOf(PNLS)], 365),
			6,
		);
	});

	it("reads the weekend in the trading day of the account", () => {
		// 20:00 UTC on a Friday is Saturday in Bangkok.
		const pnls = [100, -50, 100, -50, 100];
		const fridays = pnls.map((pnl, week) => {
			const at = new Date(Date.UTC(2025, 0, 10 + week * 7, 20)).toISOString();
			return closedTrade(at, at, pnl);
		});
		const deposit = [{ ...DEPOSIT[0], occurredAt: new Date("2025-01-09") }];
		const weeks = (idleDays: number) =>
			returnsOf(pnls).flatMap((value) => [...Array(idleDays).fill(0), value]);

		const inUtc = summarizeTrades(fridays, deposit).equityCurve;
		expect(computeSharpe(inUtc).value).toBeCloseTo(
			annualizedSharpe(weeks(4).slice(3), 252),
			6,
		);
		const inBangkok = summarizeTrades(fridays, deposit, undefined, {
			timeZone: "Asia/Bangkok",
			dayEndsAt: 0,
		}).equityCurve;
		expect(computeSharpe(inBangkok).value).toBeCloseTo(
			annualizedSharpe(weeks(5).slice(3), 365),
			6,
		);
	});

	it("does not read a deposit on a weekend day as a result", () => {
		const { equityCurve } = summarizeTrades(trades(isWeekday), [
			...DEPOSIT,
			{ occurredAt: new Date("2025-01-11T10:00:00Z"), amount: 0.01 },
		]);
		expect(computeSharpe(equityCurve).value).toBeCloseTo(
			annualizedSharpe([0, 0, 0, ...returnsOf(PNLS)], 252),
			3,
		);
	});
});

describe("computeMaxDrawdown", () => {
	it("returns zeros for an empty curve", () => {
		expect(computeMaxDrawdown([])).toEqual({
			dollars: 0,
			percent: 0,
			dollarDays: null,
			percentDays: null,
		});
	});

	it("finds the largest fall in money and the largest in percent apart", () => {
		expect(
			computeMaxDrawdown([
				point("2025-01-01", 1000, 0),
				point("2025-01-02", 500, -500),
				point("2025-01-03", 100000, -500),
				point("2025-01-06", 99400, -1100),
			]),
		).toEqual({
			dollars: 1100,
			percent: 50,
			dollarDays: { from: "2025-01-01", to: "2025-01-06" },
			percentDays: { from: "2025-01-01", to: "2025-01-02" },
		});
	});

	it("gives a fall that is the largest in both the same days", () => {
		const days = { from: "2025-01-02", to: "2025-01-03" };
		expect(
			computeMaxDrawdown([
				point("2025-01-01", 10000, 0),
				point("2025-01-02", 11000, 1000),
				point("2025-01-03", 9000, -1000),
				point("2025-01-06", 12000, 2000),
				point("2025-01-07", 11900, 1900),
			]),
		).toEqual({
			dollars: 2000,
			percent: 18.18,
			dollarDays: days,
			percentDays: days,
		});
	});

	it("keeps the percent when a withdrawal comes during a fall", () => {
		const fallen = [
			point("2025-01-01", 1000, 0),
			point("2025-01-02", 500, -500),
			point("2025-01-03", 100, -500),
		];
		expect(computeMaxDrawdown(fallen)).toMatchObject({
			dollars: 500,
			percent: 50,
			percentDays: { to: "2025-01-02" },
		});
		// The high is $200 after the withdrawal, so $110 is lost from it.
		expect(
			computeMaxDrawdown([...fallen, point("2025-01-06", 90, -510)]),
		).toMatchObject({ dollars: 510, percent: 55 });
	});

	it("does not make a percent from a withdrawal and a small loss", () => {
		expect(
			computeMaxDrawdown([
				point("2025-01-01", 10000, 0),
				point("2025-01-02", 9000, -1000),
				point("2025-01-03", 500, -1000),
				point("2025-01-06", 600, -900),
				point("2025-01-07", 590, -910),
			]),
		).toMatchObject({ dollars: 1000, percent: 10 });
	});

	it("keeps a drawdown that came before a full withdrawal and a new deposit", () => {
		expect(
			computeMaxDrawdown([
				point("2025-01-01", 1000, 0),
				point("2025-01-02", 600, -400),
				point("2025-01-03", 0, -400),
				point("2025-01-06", 5000, -400),
			]),
		).toMatchObject({ dollars: 400, percent: 40 });
	});

	it.each([0, 100])(
		"counts a withdrawal that leaves $%d after the loss of the same day",
		(left) => {
			expect(
				computeMaxDrawdown([
					point("2025-01-01", 10000, 0),
					point("2025-01-02", 9000, -1000),
					point("2025-01-03", 11000, 1000),
					point("2025-01-06", left, 950),
				]),
			).toMatchObject({ dollars: 1000, percent: 10 });
		},
	);

	it("starts a new fall after a full withdrawal", () => {
		expect(
			computeMaxDrawdown([
				point("2025-01-01", 1000, 0),
				point("2025-01-02", 600, -400),
				point("2025-01-03", 0, -400),
				point("2025-01-06", 100, -1300),
			]),
		).toEqual({
			dollars: 1300,
			percent: 90,
			dollarDays: { from: "2025-01-01", to: "2025-01-06" },
			percentDays: { from: "2025-01-03", to: "2025-01-06" },
		});
	});

	it("does not let a first deposit hide the largest fall", () => {
		expect(
			computeMaxDrawdown([
				point("2025-01-01", 0, 0),
				point("2025-01-02", 20000, 20000),
				point("2025-01-03", 1000, 1000),
				point("2025-01-06", 21000, 21000),
				point("2025-01-07", 21100, 21000),
				point("2025-01-08", 21090, 20990),
			]),
		).toMatchObject({
			dollars: 19000,
			percent: 95,
			percentDays: { from: "2025-01-02", to: "2025-01-03" },
		});
	});

	it("counts a deposit before the loss of the same day", () => {
		expect(
			computeMaxDrawdown([
				point("2025-01-01", 0, 0),
				point("2025-01-02", 900, -100),
			]),
		).toMatchObject({ dollars: 100, percent: 10 });
	});

	it("reads the percent of the largest amount without recorded money", () => {
		const noDeposit = [
			point("2025-01-01", 0, 0),
			point("2025-01-02", 10, 10),
			point("2025-01-03", -50, -50),
			point("2025-01-06", 20000, 20000),
			point("2025-01-07", 19000, 19000),
		];
		expect(computeMaxDrawdown(noDeposit)).toMatchObject({
			dollars: 1000,
			percent: 5,
			percentDays: { from: "2025-01-06", to: "2025-01-07" },
		});
		expect(
			computeMaxDrawdown([
				...noDeposit.slice(0, 3),
				point("2025-01-06", 1950, -50),
				point("2025-01-07", 1750, -250),
			]),
		).toMatchObject({ dollars: 260, percent: 12.94 });
	});

	it("computes peak-to-trough correctly", () => {
		const { dollars, percent } = computeMaxDrawdown([
			point("2024-12-31", 10000, 0),
			point("2025-01-01", 11000, 1000),
			point("2025-01-02", 9000, -1000),
			point("2025-01-03", 9500, -500),
		]);
		expect(dollars).toBe(2000);
		expect(percent).toBeCloseTo(18.18, 1);
	});

	it("does not treat a withdrawal as a drawdown", () => {
		const { dollars } = computeMaxDrawdown([
			point("2024-12-31", 10000, 0),
			point("2025-01-01", 6000, 0),
			point("2025-01-02", 6100, 100),
		]);
		expect(dollars).toBe(0);
	});

	it("does not let a deposit hide a trading loss", () => {
		const { dollars, percent } = computeMaxDrawdown([
			point("2025-01-01", 10000, 0),
			point("2025-01-02", 8000, -2000),
			point("2025-01-03", 18000, -2000),
			point("2025-01-04", 17000, -3000),
		]);
		expect(dollars).toBe(3000);
		expect(percent).toBe(20);
	});

	it("reports the percent as unavailable when the peak balance is not positive", () => {
		expect(
			computeMaxDrawdown([
				point("2024-12-31", 0, 0),
				point("2025-01-01", -100, -100),
			]),
		).toMatchObject({ dollars: 100, percent: null, percentDays: null });
	});
});

describe("computePayoffRatio", () => {
	it("is unavailable, not zero, with no losses", () => {
		expect(
			computePayoffRatio([
				closedTrade("2025-01-01T00:00:00Z", "2025-01-01T00:00:00Z", 100),
			]).ratio,
		).toBeNull();
	});

	it("is unavailable, not zero, with no wins", () => {
		expect(
			computePayoffRatio([
				closedTrade("2025-01-01T00:00:00Z", "2025-01-01T00:00:00Z", -100),
			]).ratio,
		).toBeNull();
	});

	it("divides the average win by the absolute average loss and ignores breakeven", () => {
		expect(
			computePayoffRatio([
				closedTrade("2025-01-01T00:00:00Z", "2025-01-01T00:00:00Z", 200),
				closedTrade("2025-01-02T00:00:00Z", "2025-01-02T00:00:00Z", 100),
				closedTrade("2025-01-03T00:00:00Z", "2025-01-03T00:00:00Z", -100),
				closedTrade("2025-01-04T00:00:00Z", "2025-01-04T00:00:00Z", 0),
			]),
		).toEqual({ ratio: 1.5, avgWin: 150, avgLoss: 100, wins: 2, losses: 1 });
	});
});

describe("computeAvgHoldTime", () => {
	it("returns null for an empty sample", () => {
		expect(computeAvgHoldTime([])).toEqual({ hours: null, withoutExit: 0 });
	});
	it("returns average hours", () => {
		const trades = [
			closedTrade("2025-01-01T08:00:00Z", "2025-01-01T10:00:00Z", 100), // 2h
			closedTrade("2025-01-02T08:00:00Z", "2025-01-02T12:00:00Z", 50), // 4h
		];
		expect(computeAvgHoldTime(trades)).toEqual({ hours: 3, withoutExit: 0 });
	});
	it("leaves out a trade without an exit time and counts it", () => {
		const unknown = closedTrade("2025-01-02T08:00:00Z", null, 50);
		expect(
			computeAvgHoldTime([
				closedTrade("2025-01-01T08:00:00Z", "2025-01-01T18:00:00Z", 100),
				unknown,
			]),
		).toEqual({ hours: 10, withoutExit: 1 });
		expect(computeAvgHoldTime([unknown])).toEqual({
			hours: null,
			withoutExit: 1,
		});
	});
});

describe("computeAccountReturn", () => {
	const trade = { status: TradeStatus.Closed, netPnl: 210 };

	it("divides net P&L by the balance just before entry", () => {
		expect(computeAccountReturn(trade, 10500)).toEqual({
			percent: 2,
			balanceAtEntry: 10500,
		});
	});

	it.each([0, -25])(
		"is unavailable, not zero, with a balance of %d at entry",
		(balanceAtEntry) => {
			expect(computeAccountReturn(trade, balanceAtEntry)).toEqual({
				percent: null,
				balanceAtEntry,
			});
		},
	);

	it("is unavailable for a trade that is not closed", () => {
		const open = { ...trade, status: TradeStatus.Open };
		expect(computeAccountReturn(open, 10500).percent).toBeNull();
	});
});
