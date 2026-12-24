import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Review, ReviewEditorState } from "@/hooks/use-review-editor";
import { ReviewKind, type ReviewPromise } from "@/lib/review";
import { reviewRowLabel } from "@/lib/review-period";

function sourceText({ kind, periodStart, periodEndExclusive }: ReviewPromise) {
	if (!kind || !periodStart || !periodEndExclusive)
		return "Last time you said you would";
	const days = { start: periodStart, endExclusive: periodEndExclusive };
	const label = reviewRowLabel(days, new Date().toISOString());
	return kind === ReviewKind.Weekly
		? `In the week of ${label} you said you would`
		: `On ${label} you said you would`;
}

function Answer({ kept }: { kept: boolean }) {
	const Icon = kept ? Check : X;
	return (
		<span className="flex items-center gap-1.5 text-foreground">
			<Icon aria-hidden strokeWidth={1.5} className="size-4" />
			{kept ? "Kept it" : "Did not"}
		</span>
	);
}

/** What the trader said they would do, and whether they did. */
export function ReviewPromiseAnswer({
	review,
	promise,
	isComplete,
	answer,
}: {
	review: Review;
	promise: ReviewPromise;
	isComplete: boolean;
	answer: ReviewEditorState["answer"];
}) {
	const kept = answer.isPending ? answer.variables.kept : review.commitmentKept;
	const choose = (next: boolean | null) =>
		answer.mutate({ promiseReviewId: promise.reviewId, kept: next });
	return (
		<section aria-label="Last promise">
			<div className="flex min-h-[30px] flex-wrap items-center justify-between gap-x-4 text-sm text-muted-foreground">
				<p>{sourceText(promise)}</p>
				<div className="-mr-2.5 flex items-center pointer-coarse:-mr-3.5">
					{kept === null && !isComplete && (
						<>
							<Button variant="ghost" onClick={() => choose(true)}>
								Kept it
							</Button>
							<Button variant="ghost" onClick={() => choose(false)}>
								Did not
							</Button>
						</>
					)}
					{kept !== null && (
						<div className="flex items-center gap-1 pr-2.5 has-[button]:pr-0">
							<Answer kept={kept} />
							{!isComplete && (
								<Button
									variant="ghost"
									disabled={answer.isPending}
									onClick={() => choose(null)}
								>
									Undo
								</Button>
							)}
						</div>
					)}
				</div>
			</div>
			<p className="text-base break-words whitespace-pre-wrap text-pen">
				{promise.text}
			</p>
			{answer.isPaused && (
				<output className="mt-1 block text-sm text-warning">
					You are offline. The answer is not saved yet.
				</output>
			)}
			{answer.isError && (
				<p role="alert" className="mt-1 text-sm text-warning">
					The answer was not saved. {answer.error.message}
				</p>
			)}
		</section>
	);
}
