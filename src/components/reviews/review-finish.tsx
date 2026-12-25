import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Review, ReviewEditorState } from "@/hooks/use-review-editor";
import { reviewChanges } from "@/lib/review-discrepancies";
import { reviewText } from "@/lib/review-prompts";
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
				"mt-6 space-y-2 empty:hidden",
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
		<div className="mt-4 space-y-2 text-sm empty:hidden">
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

export function ReviewFinish({
	review,
	editor,
	hasEdited,
	numbers,
}: {
	review: Review;
	editor: ReviewEditorState;
	hasEdited: boolean;
	numbers: {
		id: string;
		label: string;
		isOpen: boolean;
		onOpenChange: (isOpen: boolean) => void;
	};
}) {
	const { isComplete, autosave, finish, reopen } = editor;
	const reviewId = review.period?.id;
	return (
		<>
			<SaveNotices
				autosave={autosave}
				isComplete={isComplete}
				hasEdited={hasEdited}
			/>
			<ReviewNotices review={review} editor={editor} />
			<div className="mt-5 flex flex-wrap items-center justify-between gap-3">
				{isComplete ? (
					<div className="flex items-center gap-2">
						<span className="flex items-center gap-1.5 text-sm">
							<Check aria-hidden strokeWidth={1.5} className="size-4" />
							Reviewed
						</span>
						<Button
							variant="ghost"
							disabled={reopen.isPending || reviewId === undefined}
							onClick={() => {
								if (reviewId !== undefined) reopen.mutate(reviewId);
							}}
						>
							Reopen review
						</Button>
					</div>
				) : (
					<Button
						disabled={
							finish.isPending ||
							NEEDS_ATTENTION.includes(autosave.status) ||
							review.currency !== review.liveCurrency
						}
						onClick={() => finish.mutate()}
					>
						{finish.isPending ? "Finishing..." : "Finish review"}
					</Button>
				)}
				<Button
					variant="ghost"
					className="-mr-2.5 pointer-coarse:-mr-3.5"
					aria-expanded={numbers.isOpen}
					aria-controls={numbers.id}
					onClick={() => numbers.onOpenChange(!numbers.isOpen)}
				>
					{numbers.label}
				</Button>
			</div>
		</>
	);
}
