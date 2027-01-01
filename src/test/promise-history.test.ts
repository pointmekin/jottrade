import { describe, expect, it } from "vitest";
import {
	keptPromises,
	type PromiseRow,
	promiseHistory,
	timesPromised,
} from "@/lib/promise-history";
import { ReviewKind, ReviewStatus } from "@/lib/review";

const day = (date: number) => `2026-10-${String(date).padStart(2, "0")}`;

/** A finished daily review that made a promise and answered the one of the day before. */
const daily = (date: number, patch: Partial<PromiseRow> = {}): PromiseRow => ({
	id: date,
	kind: ReviewKind.Daily,
	status: ReviewStatus.Complete,
	periodStart: day(date),
	periodEndExclusive: day(date + 1),
	nextAction: `Promise ${date}`,
	previousReviewId: date - 1,
	previousCommitmentSnapshot: `Promise ${date - 1}`,
	commitmentKept: true,
	...patch,
});
const weekly = (start: number, patch: Partial<PromiseRow> = {}): PromiseRow =>
	daily(start, {
		id: 100 + start,
		kind: ReviewKind.Weekly,
		periodEndExclusive: day(start + 7),
		nextAction: `Week ${start}`,
		previousReviewId: 100 + start - 7,
		previousCommitmentSnapshot: `Week ${start - 7}`,
		...patch,
	});

/** The history as `review` sees it, when it looks back on the promise of `source`. */
const historyOf = (
	rows: PromiseRow[],
	review: PromiseRow,
	source: PromiseRow,
) =>
	promiseHistory([...rows, review], review, {
		reviewId: source.id,
		kind: source.kind,
		periodStart: source.periodStart,
		periodEndExclusive: source.periodEndExclusive,
		text: source.nextAction,
	});

const draft = (kept: boolean | null) => ({ kept, isComplete: false });
const countOf = (
	rows: PromiseRow[],
	kept: boolean | null,
	isComplete = false,
) => {
	const last = rows[rows.length - 1];
	const review = daily(Number(last.periodStart.slice(-2)) + 1);
	return keptPromises(historyOf(rows, review, last), { kept, isComplete });
};
const days = (...dates: number[]) => dates.map((date) => daily(date));

describe("keptPromises", () => {
	it("needs 3 answers", () => {
		// The first day answers a promise that is not in the list, so 3 days hold 2 answers.
		expect(countOf(days(1, 2, 3), null)).toBeNull();
		expect(countOf(days(1, 2, 3), true)).toMatchObject({ kept: 3, of: 3 });
		expect(countOf(days(1, 2, 3), false)).toMatchObject({ kept: 2, of: 3 });
	});

	it("counts 4 answers as 4, and at most the last 5", () => {
		expect(countOf(days(1, 2, 3, 4), true)).toMatchObject({ kept: 4, of: 4 });
		const many = countOf(days(1, 2, 3, 4, 5, 6, 7), false);
		expect(many).toMatchObject({ kept: 4, of: 5 });
		expect(many?.promises.map(({ reviewId }) => reviewId)).toEqual([
			7, 6, 5, 4, 3,
		]);
	});

	it("names a promise without an answer, and does not count it", () => {
		const rows = [
			...days(1, 2, 3),
			daily(4, { commitmentKept: null }),
			...days(5, 6),
		];
		const found = countOf(rows, null);
		expect(found).toMatchObject({ kept: 4, of: 4, withoutAnswer: 1 });
		expect(found?.promises.find(({ kept }) => kept === null)?.text).toBe(
			"Promise 3",
		);
	});

	it("counts a promise once, with the answer of the later review", () => {
		const weeks = [weekly(1), weekly(8), weekly(15)];
		const monday = daily(22, {
			previousReviewId: 115,
			previousCommitmentSnapshot: "Week 15",
		});
		const week = weekly(22, { commitmentKept: false });
		const inWeek = historyOf([...weeks, monday], week, weeks[2]);
		expect(keptPromises(inWeek, draft(false))).toMatchObject({
			kept: 2,
			of: 3,
		});
		// Undo in the week: the answer of the day counts again.
		expect(keptPromises(inWeek, draft(null))).toMatchObject({ kept: 3, of: 3 });
		const onMonday = historyOf([...weeks, week], monday, weeks[2]);
		expect(keptPromises(onMonday, draft(true))).toMatchObject({
			kind: ReviewKind.Weekly,
			kept: 2,
			of: 3,
		});
	});

	it("counts days and weeks apart", () => {
		const weeks = [weekly(1), weekly(8)];
		const history = historyOf(
			[...weeks, ...days(1, 2, 3)],
			daily(15),
			weeks[1],
		);
		expect(history.earlier.map(({ kind }) => kind)).toEqual([
			ReviewKind.Weekly,
		]);
	});

	it("shows the words that were answered, also after the old review changed", () => {
		const rows = [
			...days(1, 2, 3),
			daily(4, { nextAction: "Rewritten", status: ReviewStatus.Draft }),
			...days(5, 6),
		];
		expect(countOf(rows, null)?.promises.map(({ text }) => text)).toContain(
			"Promise 4",
		);
	});
});

describe("the promise that the review looks back on", () => {
	it("is named without an answer in a finished review, and not in a draft", () => {
		const rows = days(1, 2, 3, 4);
		expect(countOf(rows, null)).toMatchObject({ of: 3, withoutAnswer: 0 });
		expect(countOf(rows, null, true)).toMatchObject({
			of: 3,
			withoutAnswer: 1,
		});
	});

	it("does not take an answer to the words that it had before", () => {
		const source = daily(3, { nextAction: "New words" });
		const monday = daily(4, { previousCommitmentSnapshot: "Old words" });
		const history = historyOf([source, monday], daily(5), source);
		expect(history.current).toMatchObject({ text: "New words", kept: null });
	});
});

describe("timesPromised", () => {
	const same = { nextAction: " wait for the CLOSE\n" };
	const history = historyOf(
		[daily(1, same), daily(2, same), daily(3), weekly(1, same)],
		daily(8),
		daily(3),
	);

	it("ignores capitals and the spaces at the ends, and nothing more", () => {
		expect(timesPromised(history, "Wait for the close")).toBe(3);
		expect(timesPromised(history, "Wait for the close.")).toBe(1);
		expect(timesPromised(history, "  ")).toBe(0);
	});
});
