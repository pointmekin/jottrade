import { Check, X } from "lucide-react";
import { Panel } from "@/components/panel";
import { TraderNote } from "@/components/trader-note";
import { Button } from "@/components/ui/button";
import type { Review, ReviewEditorState } from "@/hooks/use-review-editor";
import { ReviewKind, type ReviewPromise } from "@/lib/review";
import { reviewRowLabel } from "@/lib/review-period";
import { cn } from "@/lib/utils";
import { KeptPromises } from "./kept-promises";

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
			<Icon
				aria-hidden
				className={cn("size-4", kept ? "text-success" : "text-destructive")}
			/>
			{kept ? "Kept it" : "Did not"}
		</span>
	);
}

/** What the trader said they would do, and whether they did. */
export function ReviewPromiseAnswer({
	review,
	promise,
	portfolioId,
	isComplete,
	answer,
}: {
	review: Review;
	promise: ReviewPromise;
	portfolioId: number;
	isComplete: boolean;
	answer: ReviewEditorState["answer"];
}) {
	const kept = answer.isPending ? answer.variables.kept : review.commitmentKept;
	const choose = (next: boolean | null) =>
		answer.mutate({ promiseReviewId: promise.reviewId, kept: next });
	return (
		<Panel
			heading="h3"
			label="Last promise"
			title="Did you keep your last promise?"
			description={sourceText(promise)}
			actions={
				kept !== null && (
					<div className="flex min-h-[30px] items-center gap-2 text-sm">
						<Answer kept={kept} />
						{!isComplete && (
							<Button
								variant="outline"
								disabled={answer.isPending}
								onClick={() => choose(null)}
							>
								Undo
							</Button>
						)}
					</div>
				)
			}
		>
			<TraderNote>{promise.text}</TraderNote>
			{kept === null && !isComplete && (
				<div className="mt-3 flex items-center gap-2">
					<Button
						variant="outline"
						disabled={answer.isPending}
						onClick={() => choose(true)}
					>
						<Check aria-hidden className="text-success" />
						Kept it
					</Button>
					<Button
						variant="outline"
						disabled={answer.isPending}
						onClick={() => choose(false)}
					>
						<X aria-hidden className="text-destructive" />
						Did not
					</Button>
				</div>
			)}
			<KeptPromises
				history={review.promiseHistory}
				kept={kept}
				isComplete={isComplete}
				portfolioId={portfolioId}
			/>
			{answer.isPaused && (
				<output className="mt-2 block text-sm text-warning">
					You are offline. The answer is not saved yet.
				</output>
			)}
			{answer.isError && (
				<p role="alert" className="mt-2 text-sm text-warning">
					The answer was not saved. {answer.error.message}
				</p>
			)}
		</Panel>
	);
}
