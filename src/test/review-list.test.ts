import { describe, expect, it } from "vitest";
import { formatMoney } from "@/lib/currency";
import {
	ReviewKind,
	type ReviewResultSnapshot,
	ReviewStatus,
} from "@/lib/review";
import {
	neighbourStart,
	reviewRows,
	rowOfReview,
	withChosen,
} from "@/lib/review-list";
import {
	reviewHeading,
	reviewRowLabel,
	shiftReviewDay,
} from "@/lib/review-period";
import { suggestPromise } from "@/lib/review-suggestion";
import type { RuleViolation } from "@/lib/risk-rule-compliance";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { UTC_DAY } from "@/lib/trading-day";

const day = (netPnl: number | null) => ({ netPnl, trades: 1 });
const results = (tradePnl: string, closedTradeCount = 1) =>
	({ tradePnl, closedTradeCount }) as ReviewResultSnapshot;
const row = (start: string, netPnl: number | null = null) => ({
	start,
	endExclusive: start,
	netPnl,
	isDue: false,
});

describe("the list of reviews", () => {
	const rows = (kind: ReviewKind, reviews = [] as never[]) =>
		reviewRows({
			days: {
				"2026-12-21": day(20),
				"2026-12-22": day(-121.5),
				"2026-12-23": day(39),
			} as never,
			reviews,
			kind,
			weekStartsOn: 1,
			clock: UTC_DAY,
			today: "2026-12-23",
		});

	it("shows a dot for a past day with a result, and not for today", () => {
		expect(
			rows(ReviewKind.Daily).map(({ start, netPnl, isDue }) => [
				start,
				netPnl,
				isDue,
			]),
		).toEqual([
			["2026-12-23", 39, false],
			["2026-12-22", -121.5, true],
			["2026-12-21", 20, true],
		]);
	});

	it("adds the days of a week, which is not due before it ends", () => {
		expect(rows(ReviewKind.Weekly)).toEqual([
			{
				start: "2026-12-21",
				endExclusive: "2026-12-28",
				netPnl: -62.5,
				isDue: false,
			},
		]);
	});

	it("shows the frozen result of a finished review, and a review of a day with no trades", () => {
		const reviews = [
			{
				start: "2026-12-22",
				endExclusive: "2026-12-23",
				status: ReviewStatus.Complete,
				results: results("-100"),
			},
			{
				start: "2026-12-20",
				endExclusive: "2026-12-21",
				status: ReviewStatus.Draft,
				results: null,
			},
		] as never[];
		const found = rows(ReviewKind.Daily, reviews);
		expect(found[1]).toMatchObject({ netPnl: -100, isDue: false });
		expect(found.at(-1)).toMatchObject({
			start: "2026-12-20",
			netPnl: null,
			isDue: false,
		});
	});

	it("keeps the result of a partial exit, whose trade is still open", () => {
		const review = {
			window: { periodStart: "2026-12-22", periodEndExclusive: "2026-12-23" },
			sources: { results: results("120.4", 0) },
		};
		expect(rowOfReview(review, "2026-12-23")).toMatchObject({
			netPnl: 120.4,
			isDue: true,
		});
		const empty = { ...review, sources: { results: results("0", 0) } };
		expect(rowOfReview(empty, "2026-12-23").netPnl).toBeNull();
		const [, finished] = rows(ReviewKind.Daily, [
			{
				start: "2026-12-22",
				endExclusive: "2026-12-23",
				status: ReviewStatus.Complete,
				results: results("120.4", 0),
			},
		] as never[]);
		expect(finished).toMatchObject({ netPnl: 120.4, isDue: false });
	});

	it("keeps the open day in the list when it is outside the period", () => {
		const listed = [row("2026-12-23"), row("2026-12-21")];
		expect(withChosen(listed, row("2026-12-21", 5))).toBe(listed);
		expect(
			withChosen(listed, row("2026-12-22")).map(({ start }) => start),
		).toEqual(["2026-12-23", "2026-12-22", "2026-12-21"]);
	});

	it("gives the open review the same row as the list", () => {
		const open = {
			window: { periodStart: "2026-12-22", periodEndExclusive: "2026-12-23" },
			sources: { results: results("-121.5") },
		};
		expect(rowOfReview(open, "2026-12-23")).toEqual(rows(ReviewKind.Daily)[1]);
		expect(rowOfReview(open, "2026-12-22").isDue).toBe(false);
		expect(
			rowOfReview(
				{
					...open,
					period: {
						status: ReviewStatus.Complete,
						resultSnapshot: results("-100"),
					},
				},
				"2026-12-23",
			),
		).toMatchObject({ netPnl: -100, isDue: false });
	});
});

describe("the names of days and weeks", () => {
	const wednesday = { start: "2026-12-23", endExclusive: "2026-12-24" };
	const week = { start: "2026-12-28", endExclusive: "2027-01-04" };

	it("shows the year only when it is not this year", () => {
		expect(reviewHeading(wednesday, "2026-12-24")).toBe("Wednesday, Dec 23");
		expect(reviewRowLabel(wednesday, "2026-12-24")).toBe("Wed Dec 23");
		expect(reviewHeading(wednesday, "2027-01-02")).toBe(
			"Wednesday, Dec 23, 2026",
		);
		expect(reviewRowLabel(week, "2026-12-24")).toMatch(
			/^Dec 28 . Jan 3, 2027$/,
		);
	});

	it("moves one day or one week", () => {
		expect(shiftReviewDay("2026-12-31", ReviewKind.Daily, 1)).toBe(
			"2027-01-01",
		);
		expect(shiftReviewDay("2027-01-04", ReviewKind.Weekly, -1)).toBe(
			"2026-12-28",
		);
	});
});

describe("the suggested promise", () => {
	const options = { currency: "USD", unit: "day" as const, formatMoney };
	const broken = {
		kind: RiskRuleKind.DailyTradeCount,
		limit: 3,
	} as RuleViolation;

	it("takes the most frequent mistake of the day before a broken rule", () => {
		expect(
			suggestPromise(
				[
					{ mistake: "FOMO", result: 10 },
					{ mistake: "Early Exit,Revenge Trading", result: -40 },
					{ mistake: "Revenge Trading", result: -20 },
				],
				[broken],
				options,
			),
		).toEqual({
			promise: "Take a break after a loss before the next trade.",
			reason: "Revenge trading came up twice that day, -$60.00.",
		});
	});

	it("uses a broken rule, and says nothing when nothing went wrong", () => {
		expect(suggestPromise([], [broken], options)?.promise).toBe(
			"Stop after 3 trades a day.",
		);
		expect(
			suggestPromise([{ mistake: "Own words", result: -5 }], [], options),
		).toBeNull();
	});
});

describe("the arrows", () => {
	const rows = ["2026-10-14", "2026-09-28"].map((start) => ({
		start,
		endExclusive: start,
		netPnl: 1,
		isDue: false,
	}));
	const lastDay = "2026-10-20";

	it("go one day at a time after the end of the period", () => {
		expect(neighbourStart(rows, "2026-10-20", -1, lastDay)).toBe("2026-10-14");
		expect(neighbourStart(rows, "2026-10-21", -1, lastDay)).toBeUndefined();
	});

	it("go to the nearest day of the list, and stop at its ends", () => {
		expect(neighbourStart(rows, "2026-09-28", 1, lastDay)).toBe("2026-10-14");
		expect(neighbourStart(rows, "2026-10-14", -1, lastDay)).toBe("2026-09-28");
		expect(neighbourStart(rows, "2026-10-01", -1, lastDay)).toBe("2026-09-28");
		expect(neighbourStart(rows, "2026-10-14", 1, lastDay)).toBeUndefined();
		expect(neighbourStart(rows, "2026-08-03", 1, lastDay)).toBeUndefined();
		expect(neighbourStart([], "2026-08-03", 1, lastDay)).toBeUndefined();
	});
});
