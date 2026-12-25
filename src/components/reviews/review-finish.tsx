import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Review, ReviewEditorState } from "@/hooks/use-review-editor";
import { ReviewKind } from "@/lib/review";
import { reviewChanges } from "@/lib/review-discrepancies";
import { reviewText } from "@/lib/review-prompts";
import { closedInReview } from "@/lib/review-trades";
import { cn } from "@/lib/utils";
import { ReviewSaveStatus } from "./review-save-status";

type SaveStatus = ReviewEditorState["autosave"]["status"];

/** The trader must see these while they write at the top of the page. */
const NEEDS_ATTENTION: SaveStatus[] = ["error", "conflict", "storage-error"];

function SaveNotices({
	autosave,
	isComplete,
	hasEdited,
}: {
	autosave: ReviewEditorState["autosave"];
	isComplete: boolean;
	hasEdited: boolean;
}) {
	const { status } = autosave;
	const isPendingAfterFinish = isComplete && status !== "saved";
	const isUrgent = !isComplete && NEEDS_ATTENTION.includes(status);
	return (
		<div
			className={cn(
				"mt-3 space-y-2 empty:hidden",
				isUrgent &&
					"sticky bottom-16 z-10 rounded-md border border-edge bg-background p-3 md:bottom-3",
			)}
		>
			{!isComplete && (hasEdited || status !== "saved") && (
				<ReviewSaveStatus
					{...autosave}
					retry={() => {
						void autosave.flush();
					}}
					reload={() => {
						void autosave.reload();
					}}
					serverText={reviewText(autosave.serverFields)}
				/>
			)}
			{isPendingAfterFinish && (
				<p role="alert" className="text-sm">
					A pending draft is kept on this device. This completed review shows
					saved text. Copy the draft or reopen the review to revise it.
				</p>
			)}
			{(status === "storage-error" || isPendingAfterFinish) && (
				<Button
					variant="outline"
					onClick={() =>
						navigator.clipboard.writeText(reviewText(autosave.fields))
					}
				>
					Copy review text
				</Button>
			)}
		</div>
	);
}

/** What the trader must know before or after the review is finished. */
function ReviewNotices({
	review,
	editor: { isComplete, finish, reopen },
}: {
	review: Review;
	editor: ReviewEditorState;
}) {
	const error = finish.error ?? reopen.error;
	return (
		<div className="mt-3 space-y-2 text-sm empty:hidden">
			{review.currency !== review.liveCurrency && (
				<p role="alert">
					Saved currency: {review.currency}. Current account currency:{" "}
					{review.liveCurrency}. Live and saved amounts use different currencies
					and cannot be compared directly.
				</p>
			)}
			{isComplete && reviewChanges(review).total > 0 && (
				<p>
					<span className="text-warning">Changed since.</span> Some records
					differ from the ones you finished with. This review keeps the old
					facts.
				</p>
			)}
			{finish.isPaused && (
				<output className="block text-warning">
					You are offline. The review is finished when you are back online.
				</output>
			)}
			{error && (
				<p role="alert" className="text-warning">
					{error.message}
				</p>
			)}
		</div>
	);
}

/** What the button does, so the trader knows it before they press it. */
function finishText({ sources }: Review, kind: ReviewKind) {
	const closed = sources.trades.filter(closedInReview).length;
	const effects = "This saves the numbers and locks your text";
	const reopening = "You can reopen the review later.";
	if (kind === ReviewKind.Weekly)
		return `${effects}. It does not mark the trades of the week as reviewed. ${reopening}`;
	if (closed === 0) return `${effects}. ${reopening}`;
	const marked =
		closed === 1 ? "the closed trade" : `the ${closed} closed trades`;
	return `${effects}, and marks ${marked} as reviewed. ${reopening}`;
}

export function ReviewFinish({
	review,
	kind,
	editor,
	hasEdited,
}: {
	review: Review;
	kind: ReviewKind;
	editor: ReviewEditorState;
	hasEdited: boolean;
}) {
	const { isComplete, autosave, finish, reopen } = editor;
	const reviewId = review.period?.id;
	return (
		<div className="rounded-lg border border-edge bg-card p-4">
			<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
				<div className="min-w-0 flex-1 basis-64 space-y-0.5">
					<p className="flex items-center gap-1.5 font-medium">
						{isComplete && (
							<Check aria-hidden className="size-4 text-success" />
						)}
						{isComplete ? "This review is finished" : "Are you done?"}
					</p>
					<p className="text-sm text-pretty text-muted-foreground">
						{isComplete
							? "The text and the numbers are locked. Reopen the review to change them."
							: finishText(review, kind)}
					</p>
				</div>
				{isComplete ? (
					<Button
						variant="outline"
						disabled={reopen.isPending || reviewId === undefined}
						onClick={() => {
							if (reviewId !== undefined) reopen.mutate(reviewId);
						}}
					>
						Reopen review
					</Button>
				) : (
					<Button
						disabled={
							finish.isPending ||
							NEEDS_ATTENTION.includes(autosave.status) ||
							review.currency !== review.liveCurrency
						}
						onClick={() => finish.mutate()}
					>
						<Check aria-hidden />
						{finish.isPending ? "Finishing..." : "Finish review"}
					</Button>
				)}
			</div>
			<SaveNotices
				autosave={autosave}
				isComplete={isComplete}
				hasEdited={hasEdited}
			/>
			<ReviewNotices review={review} editor={editor} />
		</div>
	);
}
