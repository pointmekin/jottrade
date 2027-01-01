import { ReviewKind, type ReviewPromise, ReviewStatus } from "./review";

const LAST_PROMISES = 5;
const FEWEST_ANSWERS = 3;

/** A review as the one that made a promise, and as the one that answered an earlier promise. */
export type PromiseRow = {
	id: number;
	kind: ReviewKind;
	status: ReviewStatus;
	periodStart: string;
	periodEndExclusive: string;
	nextAction: string;
	previousReviewId: number | null;
	previousCommitmentSnapshot: string | null;
	commitmentKept: boolean | null;
};

type LookingBack = Pick<
	PromiseRow,
	"kind" | "periodStart" | "periodEndExclusive"
>;

export type PastPromise = {
	reviewId: number;
	kind: ReviewKind;
	start: string;
	endExclusive: string;
	text: string;
	/** Null is no answer. */
	kept: boolean | null;
};

const normalized = (text: string) => text.trim().toLowerCase();

/** When a day and a week end together, the week is later, as in `lastPromise`. */
const isLater = (a: LookingBack, b: LookingBack) =>
	a.periodEndExclusive === b.periodEndExclusive
		? a.kind === ReviewKind.Weekly && b.kind === ReviewKind.Daily
		: a.periodEndExclusive > b.periodEndExclusive;

/** The answer that counts for each promise. No column says when an answer was given, so the latest review has it. */
function latestAnswers(rows: PromiseRow[]) {
	const answers = new Map<number, PromiseRow>();
	for (const row of rows) {
		if (row.commitmentKept === null || row.previousReviewId === null) continue;
		const known = answers.get(row.previousReviewId);
		if (!known || isLater(row, known)) answers.set(row.previousReviewId, row);
	}
	return answers;
}

function pastPromise(row: PromiseRow, answer: PromiseRow | undefined) {
	const promise = {
		reviewId: row.id,
		kind: row.kind,
		start: row.periodStart,
		endExclusive: row.periodEndExclusive,
	};
	if (answer)
		return {
			...promise,
			text: answer.previousCommitmentSnapshot ?? row.nextAction,
			kept: answer.commitmentKept,
		};
	return { ...promise, text: row.nextAction, kept: null };
}

/** From the newest to the last of the five that have an answer, with those between them that have none. */
function lastAnswered(promises: PastPromise[]) {
	const answered = promises
		.filter(({ kept }) => kept !== null)
		.slice(0, LAST_PROMISES);
	const last = answered.at(-1);
	return {
		answered,
		shown: last ? promises.slice(0, promises.indexOf(last) + 1) : [],
	};
}

/**
 * What a review needs to count the promises up to the one that it looks back
 * on. Its own answer is not in here, so the page can count the answer that it shows.
 */
export function promiseHistory(
	rows: PromiseRow[],
	review: LookingBack,
	promise: ReviewPromise | null,
) {
	const isThisReview = (row: PromiseRow) =>
		row.kind === review.kind && row.periodStart === review.periodStart;
	const others = rows.filter((row) => !isThisReview(row));
	const isPromised = (row: PromiseRow) =>
		row.status === ReviewStatus.Complete && row.nextAction.trim() !== "";
	const answers = latestAnswers(others);
	const source = others.find((row) => row.id === promise?.reviewId);
	const found = source && answers.get(source.id);
	// The trader can reopen a review and change its promise. An answer to the old words does not count for the new ones.
	const other =
		found?.previousCommitmentSnapshot === promise?.text ? found : undefined;
	const earlier = others
		.filter(
			(row) =>
				source &&
				row.kind === source.kind &&
				row.periodStart < source.periodStart &&
				(answers.has(row.id) || isPromised(row)),
		)
		.sort((a, b) => b.periodStart.localeCompare(a.periodStart))
		.map((row) => pastPromise(row, answers.get(row.id)));
	return {
		/** The promise that the review looks back on, with the answer of another review. */
		current:
			source && promise
				? { ...pastPromise(source, other), text: promise.text }
				: null,
		isOtherAnswerLater: other ? isLater(other, review) : false,
		earlier: lastAnswered(earlier).shown,
		/** The promises of earlier reviews of the same kind, to compare a new one with. */
		promisedBefore: others
			.filter(
				(row) =>
					row.kind === review.kind &&
					row.periodStart < review.periodStart &&
					isPromised(row),
			)
			.map((row) => normalized(row.nextAction)),
	};
}

export type PromiseHistory = ReturnType<typeof promiseHistory>;

/** "You kept 3 of your last 5 promises", with the answer that the open review shows. Null with too few answers. */
export function keptPromises(
	history: PromiseHistory,
	{ kept, isComplete }: { kept: boolean | null; isComplete: boolean },
) {
	const { current, earlier, isOtherAnswerLater } = history;
	if (!current) return null;
	const answer = isOtherAnswerLater ? current.kept : (kept ?? current.kept);
	// A draft asks about this promise now, so its list does not say that the answer is missing.
	const newest =
		answer === null && !isComplete ? [] : [{ ...current, kept: answer }];
	const { answered, shown } = lastAnswered([...newest, ...earlier]);
	if (answered.length < FEWEST_ANSWERS) return null;
	return {
		kind: current.kind,
		kept: answered.filter((promise) => promise.kept).length,
		of: answered.length,
		withoutAnswer: shown.length - answered.length,
		promises: shown,
	};
}

/** How many times the trader made this promise, with this one. */
export const timesPromised = (
	{ promisedBefore }: PromiseHistory,
	text: string,
) =>
	text.trim() === ""
		? 0
		: promisedBefore.filter((before) => before === normalized(text)).length + 1;
