import { sql } from "drizzle-orm";
import { db } from "@/db";
import { appendReviewLine } from "@/lib/insight-review";
import {
	type ReviewFields,
	ReviewKind,
	ReviewStatus,
	reviewClock,
	reviewFieldsSchema,
} from "@/lib/review";
import { reviewPeriod } from "@/lib/review-period";
import { type DayClock, isSameClock, tradingDay } from "@/lib/trading-day";
import {
	reviewedTradesWrite,
	reviewSignatureCheck,
	reviewSourceWrites,
} from "./review-write-sql";
import { readReview, reviewAccount } from "./reviews";

const SAVE_ATTEMPTS = 3;
const CHANGED =
	"This review or its sources changed elsewhere. Your draft is kept. Reload to resolve.";

type ReviewInput = {
	portfolioId: number;
	kind: ReviewKind;
	start: string;
	expectedRevision: number;
	fields: ReviewFields;
	complete: boolean;
	/** The day that the page showed. An older page does not send it. */
	day?: DayClock;
};

export async function saveReview(
	userId: string,
	data: ReviewInput,
	attempt = 1,
) {
	const review = await readReview(userId, data);
	if (review.window.periodStart !== data.start)
		throw new Error("Select the start of this review week.");
	if (data.complete && review.currency !== review.liveCurrency)
		throw new Error(
			"The account currency differs from this saved review. Restore its original currency before completing it.",
		);
	if (
		data.complete &&
		data.day &&
		!isSameClock(data.day, reviewClock(review.window))
	)
		throw new Error(CHANGED);
	const saved = await writeReview(userId, data, review);
	if (saved) return { revision: saved.revision, fields: data.fields };
	// The notes and mistakes of the trades save from the same page. A draft that lost
	// only against them is not in conflict; a completion must show the trader the change.
	const isSameDraft =
		review.revision === data.expectedRevision &&
		review.period?.status !== ReviewStatus.Complete;
	if (data.complete || !isSameDraft || attempt === SAVE_ATTEMPTS)
		throw new Error(CHANGED);
	return saveReview(userId, data, attempt + 1);
}
async function writeReview(
	userId: string,
	data: ReviewInput,
	review: Awaited<ReturnType<typeof readReview>>,
) {
	const { window, sources, promise, accountDay } = review;
	const value = data.fields;
	const status = data.complete ? ReviewStatus.Complete : ReviewStatus.Draft;
	const statement = sql`with saved as (
 insert into review_periods(user_id,portfolio_id,kind,status,period_start,period_end_exclusive,timezone_snapshot,day_ends_at_snapshot,week_starts_on_snapshot,currency_snapshot,intent,execution,lesson,next_action,notes,commitment_reflection,previous_review_id,previous_commitment_snapshot,revision,result_snapshot,completed_at)
 select ${userId},${data.portfolioId},${data.kind},${status},${window.periodStart}::date,${window.periodEndExclusive}::date,${window.timezoneSnapshot},${window.dayEndsAtSnapshot},${review.weekStartsOn},${review.currency},${value.intent},${value.execution},${value.lesson},${value.nextAction},${value.notes},${value.commitmentReflection},${promise?.reviewId ?? null},${promise?.text ?? null},1,${data.complete ? JSON.stringify(sources.results) : null}::jsonb,case when ${data.complete} then now() else null end
 where ${data.expectedRevision === 0 || Boolean(review.period)} and exists(select 1 from portfolios where id=${data.portfolioId} and user_id=${userId} and coalesce(currency,'USD')=${review.liveCurrency} and review_timezone=${accountDay.timeZone} and day_ends_at=${accountDay.dayEndsAt}) and ${reviewSignatureCheck(userId, data.portfolioId, review)}
 on conflict(portfolio_id,kind,period_start) do update set intent=excluded.intent,execution=excluded.execution,lesson=excluded.lesson,next_action=excluded.next_action,notes=excluded.notes,commitment_reflection=excluded.commitment_reflection,previous_review_id=case when review_periods.commitment_kept is null then excluded.previous_review_id else review_periods.previous_review_id end,previous_commitment_snapshot=case when review_periods.commitment_kept is null then excluded.previous_commitment_snapshot else review_periods.previous_commitment_snapshot end,status=excluded.status,revision=review_periods.revision+1,updated_at=now(),result_snapshot=coalesce(excluded.result_snapshot,review_periods.result_snapshot),completed_at=excluded.completed_at,timezone_snapshot=case when ${data.complete} then excluded.timezone_snapshot else review_periods.timezone_snapshot end,day_ends_at_snapshot=case when ${data.complete} then excluded.day_ends_at_snapshot else review_periods.day_ends_at_snapshot end
 where review_periods.user_id=${userId} and review_periods.revision=${data.expectedRevision} and review_periods.status=${ReviewStatus.Draft}
 returning id,revision
 ), ${reviewSourceWrites(review, data.complete)}, ${reviewedTradesWrite(userId, data.portfolioId, review, data.complete && data.kind === ReviewKind.Daily)} select revision from saved`;
	const result = await db.batch([
		db.execute(
			sql`select id from portfolios where id=${data.portfolioId} and user_id=${userId} order by id for update`,
		),
		db.execute(
			// Locks every trade: an edit that moves one into the period must finish first.
			// The count keeps the ids of the whole account out of the reply.
			sql`select count(*) from (select id from trades where portfolio_id=${data.portfolioId} and user_id=${userId} order by id for update) locked`,
		),
		db.execute(
			sql`select id from cash_flows where portfolio_id=${data.portfolioId} and user_id=${userId} order by id for update`,
		),
		db.execute<{ revision: number }>(statement),
	]);
	return result[3].rows.at(0);
}
export async function reopenReview(
	userId: string,
	portfolioId: number,
	id: number,
	expectedRevision: number,
) {
	const result = await db.batch([
		db.execute(
			sql`select id from portfolios where id=${portfolioId} and user_id=${userId} order by id for update`,
		),
		db.execute<{ revision: number }>(
			sql`update review_periods set status=${ReviewStatus.Draft},revision=revision+1,updated_at=now(),completed_at=null where id=${id} and portfolio_id=${portfolioId} and user_id=${userId} and revision=${expectedRevision} and status=${ReviewStatus.Complete} returning revision`,
		),
	]);
	if (!result[1].rows.length)
		throw new Error("This review changed elsewhere. Reload before reopening.");
	return { success: true };
}
export async function appendNextAction(
	userId: string,
	portfolioId: number,
	line: string,
) {
	const account = await reviewAccount(userId, portfolioId);
	const today = tradingDay(new Date(), account.clock);
	const scope = {
		portfolioId,
		kind: ReviewKind.Weekly,
		start: reviewPeriod(today, ReviewKind.Weekly, account.reviewWeekStartsOn)
			.periodStart,
	};
	const review = await readReview(userId, scope);
	if (review.period?.status === ReviewStatus.Complete)
		throw new Error(
			"This week's review is complete. Reopen it to add the action.",
		);
	const nextAction = appendReviewLine(review.fields.nextAction, line);
	if (nextAction === review.fields.nextAction)
		return { start: scope.start, added: false };
	const fields = reviewFieldsSchema.safeParse({ ...review.fields, nextAction });
	if (!fields.success)
		throw new Error(
			"The next action of this week's review is too long. Shorten it in Reviews first.",
		);
	await saveReview(userId, {
		...scope,
		expectedRevision: review.revision,
		fields: fields.data,
		complete: false,
	});
	return { start: scope.start, added: true };
}
