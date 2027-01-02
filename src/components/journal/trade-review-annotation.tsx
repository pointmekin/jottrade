import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import { ReviewSaveStatus } from "@/components/reviews/review-save-status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAccounts } from "@/hooks/use-accounts";
import { useTradeNote } from "@/hooks/use-trade-note";
import { authClient } from "@/lib/auth-client";
import { copyText } from "@/lib/copy-text";
import { invalidateTradeQueries, QueryKey } from "@/lib/query-keys";
import { joinNote, splitNote } from "@/lib/trade-note";
import {
	getTradeReviewAnnotation,
	saveTradeReviewAnnotation,
} from "@/server/tradeReviewActions";
import { TradeReviewStatus } from "./trade-review-status";

const noteLabelClass = (hasTitle: boolean) =>
	hasTitle ? "sr-only" : "block text-sm font-medium";

type Annotation = Awaited<ReturnType<typeof getTradeReviewAnnotation>>;

/** The note of a trade, and its review state in the bar of the page. */
export function TradeReviewAnnotation({
	tradeId,
	reviewBar,
	hasTitle = false,
	children,
}: {
	tradeId: number;
	/** The section of the page already names the note. */
	hasTitle?: boolean;
	/** The sticky bar for the review state. A page that finishes the review of the whole day has none. */
	reviewBar?: HTMLElement | null;
	children?: ReactNode;
}) {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	const portfolioId = activeAccount?.id;
	const userId = session?.user.id;
	const query = useQuery({
		queryKey: [QueryKey.TradeReviewAnnotation, userId, portfolioId, tradeId],
		queryFn: () =>
			getTradeReviewAnnotation({
				data: { portfolioId: portfolioId as number, id: tradeId },
			}),
		enabled: !!userId && portfolioId !== undefined,
	});
	if (query.isError)
		return (
			<div className="space-y-5">
				<p role="alert" className="text-sm">
					Your note could not be loaded.{" "}
					<Button variant="outline" onClick={() => query.refetch()}>
						Retry
					</Button>
				</p>
				{children}
			</div>
		);
	if (!query.data || !userId || !portfolioId)
		return (
			<div className="space-y-5">
				<div aria-busy="true">
					<p className={noteLabelClass(hasTitle)}>Your note</p>
					<Skeleton className="mt-2 h-24 w-full" />
				</div>
				{children}
			</div>
		);
	return (
		<AnnotationEditor
			key={`${userId}:${portfolioId}:${tradeId}`}
			userId={userId}
			portfolioId={portfolioId}
			tradeId={tradeId}
			annotation={query.data}
			reviewBar={reviewBar}
			hasTitle={hasTitle}
		>
			{children}
		</AnnotationEditor>
	);
}
function AnnotationEditor({
	userId,
	portfolioId,
	tradeId,
	annotation,
	reviewBar,
	hasTitle,
	children,
}: {
	userId: string;
	portfolioId: number;
	tradeId: number;
	annotation: Annotation;
	reviewBar?: HTMLElement | null;
	hasTitle: boolean;
	children: ReactNode;
}) {
	const queryClient = useQueryClient();
	const [hasEdited, setHasEdited] = useState(false);
	const scope = { portfolioId, id: tradeId };
	const autosave = useTradeNote({ userId, portfolioId, tradeId }, annotation);
	const review = useMutation({
		mutationFn: async () => {
			// The note can still wait for its save when the trader presses the button.
			const settled = await autosave.settle();
			if (settled.status !== "saved")
				throw new Error("Your note is not saved yet. Save it, then try again.");
			return saveTradeReviewAnnotation({
				data: {
					...scope,
					expectedRevision: settled.revision,
					notes: settled.fields.notes,
					review: annotation.reviewed ? "REOPEN" : "COMPLETE",
					expectedFingerprint: annotation.fingerprint,
				},
			});
		},
		onSuccess: () => invalidateTradeQueries(queryClient),
	});
	const { importText, words, source } = splitNote(autosave.fields.notes);
	const noteId = `trade-notes-${tradeId}`;
	return (
		<div className="space-y-5">
			<section className="space-y-2" aria-label="Your note">
				<label className={noteLabelClass(hasTitle)} htmlFor={noteId}>
					Your note
				</label>
				<Textarea
					id={noteId}
					value={words}
					maxLength={20000 - importText.length - 2}
					className="min-h-24"
					placeholder="What did you see, and what did you do?"
					onChange={(event) => {
						setHasEdited(true);
						autosave.edit({ notes: joinNote(importText, event.target.value) });
					}}
					onBlur={() => {
						void autosave.flush();
					}}
				/>
				{source && (
					<p className="text-xs text-muted-foreground">
						{`From your broker: ${source}.`}
					</p>
				)}
				{(hasEdited || autosave.status !== "saved") && (
					<ReviewSaveStatus
						{...autosave}
						retry={() => {
							void autosave.flush();
						}}
						reload={() => {
							void autosave.reload();
						}}
						serverText={autosave.serverFields.notes}
					/>
				)}
				{autosave.status === "storage-error" && (
					<Button
						variant="outline"
						onClick={() => copyText(autosave.fields.notes)}
					>
						Copy your note
					</Button>
				)}
			</section>
			{children}
			{reviewBar &&
				createPortal(
					<TradeReviewStatus
						isReviewed={annotation.reviewed}
						isDisabled={review.isPending}
						error={review.error?.message}
						onToggle={() => review.mutate()}
					/>,
					reviewBar,
				)}
		</div>
	);
}
