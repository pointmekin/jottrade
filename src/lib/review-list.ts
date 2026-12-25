import type { DailyResults } from "./calendar-days";
import {
	hasOtherDay,
	type ReviewKind,
	type ReviewResultSnapshot,
	ReviewStatus,
	type ReviewWindow,
} from "./review";
import { reviewPeriod } from "./review-period";
import type { DayClock } from "./trading-day";

export type ReviewRow = {
	start: string;
	endExclusive: string;
	/** Trades only, after fees. Null when nothing closed. */
	netPnl: number | null;
	/** Something closed, the period is over, and its review is not finished. */
	isDue: boolean;
};

type ListedReview = {
	start: string;
	endExclusive: string;
	status: ReviewStatus;
	results: ReviewResultSnapshot | null;
} & Pick<ReviewWindow, "timezoneSnapshot" | "dayEndsAtSnapshot">;

/** The newest first: each day or week with trades, and each that has a review. */
export function reviewRows({
	days,
	reviews,
	kind,
	weekStartsOn,
	clock,
	today,
}: {
	days: DailyResults;
	reviews: ListedReview[];
	kind: ReviewKind;
	weekStartsOn: number;
	/** The day of the account, which the results of the days use. */
	clock: DayClock;
	today: string;
}): ReviewRow[] {
	const rows = new Map<string, ReviewRow>();
	for (const [day, { netPnl }] of Object.entries(days)) {
		const { periodStart, periodEndExclusive } = reviewPeriod(
			day,
			kind,
			weekStartsOn,
		);
		const known = rows.get(periodStart)?.netPnl ?? null;
		rows.set(periodStart, {
			start: periodStart,
			endExclusive: periodEndExclusive,
			netPnl: netPnl === null ? known : (known ?? 0) + netPnl,
			isDue: false,
		});
	}
	const completed = new Set<string>();
	for (const review of reviews) {
		const { start, endExclusive, status, results } = review;
		const row = rows.get(start) ?? { start, netPnl: null, isDue: false };
		const isComplete = status === ReviewStatus.Complete;
		if (isComplete) completed.add(start);
		rows.set(start, {
			...row,
			endExclusive,
			// A finished review shows its frozen result, so its row shows the same one.
			// Opened again, it still counts its own day, and the days here are other ones.
			netPnl:
				isComplete || (results && hasOtherDay(review, clock))
					? closedResult(results)
					: row.netPnl,
		});
	}
	return [...rows.values()]
		.map((row) => ({
			...row,
			isDue:
				row.netPnl !== null &&
				row.endExclusive <= today &&
				!completed.has(row.start),
		}))
		.sort((a, b) => b.start.localeCompare(a.start));
}

function closedResult(results: ReviewResultSnapshot | null) {
	if (!results?.tradePnl) return null;
	const netPnl = Number(results.tradePnl);
	// A partial exit has a result, and its trade is still open.
	return results.closedTradeCount === 0 && netPnl === 0 ? null : netPnl;
}

/** The day on the page is always in the list, also outside the period or with no trades. */
export function withChosen(rows: ReviewRow[], chosen: ReviewRow) {
	if (rows.some((row) => row.start === chosen.start)) return rows;
	return [...rows, chosen].sort((a, b) => b.start.localeCompare(a.start));
}

/** The nearest day or week of the list in a direction, so the arrows skip the days without trades. */
export function neighbourStart(
	rows: ReviewRow[],
	start: string,
	direction: 1 | -1,
	lastDay: string,
) {
	const starts = rows.map((row) => row.start).sort();
	// Outside the period of the list, there can be days that the list does not show.
	if (start < starts[0] || start > lastDay) return undefined;
	return direction === 1
		? starts.find((one) => one > start)
		: starts.filter((one) => one < start).at(-1);
}

/** The row of the review that is open, from the review itself. */
export function rowOfReview(
	review: {
		window: { periodStart: string; periodEndExclusive: string };
		period?: {
			status: ReviewStatus;
			resultSnapshot: ReviewResultSnapshot | null;
		};
		sources: { results: ReviewResultSnapshot };
	},
	today: string,
): ReviewRow {
	const { periodStart: start, periodEndExclusive: endExclusive } =
		review.window;
	const isComplete = review.period?.status === ReviewStatus.Complete;
	const netPnl = closedResult(
		isComplete
			? (review.period?.resultSnapshot ?? null)
			: review.sources.results,
	);
	const isDue = netPnl !== null && !isComplete && endExclusive <= today;
	return { start, endExclusive, netPnl, isDue };
}
