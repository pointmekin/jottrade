import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { Review } from "@/hooks/use-review-editor";
import { copyText } from "@/lib/copy-text";
import { nextDayKey } from "@/lib/date";
import {
	followsAccountDay,
	hasOtherDay,
	type ReviewFields,
	type ReviewKind,
	reviewClock,
} from "@/lib/review";
import { reviewRowLabel } from "@/lib/review-period";
import { reviewText } from "@/lib/review-prompts";
import { plural } from "@/lib/risk-rule-format";
import { dayEndsText, tradingDay } from "@/lib/trading-day";

/** A review from before the trader changed when the day ends. A draft moved to the new day; a finished one did not. */
export function ReviewDayNotice({
	review,
	kind,
	fields,
}: {
	review: Review;
	kind: ReviewKind;
	fields: ReviewFields;
}) {
	const { period, accountDay, movedDays, window } = review;
	if (!period || !hasOtherDay(period, accountDay)) return null;
	const before = dayEndsText([reviewClock(period)]);
	const now = dayEndsText([accountDay]);
	const today = tradingDay(new Date(), accountDay);
	if (!followsAccountDay(period, accountDay))
		return (
			<p className="mt-4 text-sm text-muted-foreground">
				{`You finished this review when your trading day ended ${before}. It keeps that day. Your day now ends ${now}.`}
			</p>
		);
	const text = reviewText(fields);
	return (
		<section
			aria-label="Your trading day changed"
			className="mt-4 space-y-2 rounded-lg bg-secondary p-3 text-sm"
		>
			<p>
				{`You began this draft when your trading day ended ${before}. It now ends ${now}, so this review can have other trades. Your text is kept.`}
				{window.periodStart > today && " This day has not started yet."}
			</p>
			{movedDays.length > 0 && (
				<p className="flex flex-wrap items-center gap-x-3">
					<span className="text-muted-foreground">Now on another day:</span>
					{movedDays.map(({ day, trades }) => (
						<Link
							key={day}
							to="/reviews"
							search={(previous) => ({
								...previous,
								kind,
								day,
								start: undefined,
							})}
							className="inline-flex items-center underline underline-offset-4 pointer-coarse:min-h-11"
						>
							{`${reviewRowLabel({ start: day, endExclusive: nextDayKey(day) }, today)}, ${plural(trades, "trade")}`}
						</Link>
					))}
				</p>
			)}
			{text && (
				<Button variant="outline" size="sm" onClick={() => copyText(text)}>
					Copy review text
				</Button>
			)}
		</section>
	);
}
