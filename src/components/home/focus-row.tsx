import { Check, X } from "lucide-react";
import { TraderNote } from "@/components/trader-note";
import { Button } from "@/components/ui/button";
import { useAnswerFocus, useReviewFocus } from "@/hooks/use-home";
import type { ReviewFocus } from "@/server/homeActions";
import { HomeQuery } from "./home-query";

const PLAIN_CLASS =
	"h-7 px-0 text-muted-foreground hover:text-foreground pointer-coarse:h-9 pointer-coarse:px-0";

function Answered({ kept }: { kept: boolean }) {
	const Icon = kept ? Check : X;
	return (
		<span className="flex items-center gap-1.5">
			<Icon aria-hidden strokeWidth={1.5} className="size-4 shrink-0" />
			{kept ? "Kept it" : "Did not. It is noted for your review."}
		</span>
	);
}

function Focus({ focus }: { focus: ReviewFocus }) {
	const answer = useAnswerFocus();
	const kept = answer.isPending ? answer.variables.kept : focus.kept;
	const choose = (next: boolean | null) =>
		answer.mutate({ promiseReviewId: focus.reviewId, kept: next });
	// The review of today is finished, so it keeps its answer.
	const canAnswer = !focus.isComplete;
	return (
		<>
			<h2 className="text-sm text-muted-foreground">Your focus</h2>
			<TraderNote className="mt-1.5 w-fit max-w-full">
				<span className="line-clamp-4">{focus.text}</span>
			</TraderNote>
			<div className="mt-2 flex min-h-7 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
				{kept === null && canAnswer && (
					<>
						<Button variant="outline" size="sm" onClick={() => choose(true)}>
							<Check aria-hidden strokeWidth={1.5} />
							Kept it
						</Button>
						<Button variant="outline" size="sm" onClick={() => choose(false)}>
							<X aria-hidden strokeWidth={1.5} />
							Did not
						</Button>
					</>
				)}
				{kept !== null && <Answered kept={kept} />}
				{kept !== null && canAnswer && (
					<Button
						variant="link"
						className={PLAIN_CLASS}
						aria-disabled={answer.isPending}
						onClick={() => !answer.isPending && choose(null)}
					>
						Undo
					</Button>
				)}
			</div>
			{answer.isPaused && (
				<output className="block text-sm text-warning">
					You are offline. The answer is not saved yet.
				</output>
			)}
			{answer.isError && (
				<p role="alert" className="text-sm text-warning">
					The answer was not saved. {answer.error.message}
				</p>
			)}
		</>
	);
}

/** What the trader said they would do, from the last finished review. */
export function FocusRow() {
	const query = useReviewFocus();
	if (query.data === null || query.isPending) return null;
	return (
		<section aria-label="Your focus" className="min-w-0">
			<HomeQuery query={query} name="focus">
				{(focus) => focus && <Focus focus={focus} />}
			</HomeQuery>
		</section>
	);
}
