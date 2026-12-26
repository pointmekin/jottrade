import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { ReviewSaveStatus } from "@/components/reviews/review-save-status";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAccounts } from "@/hooks/use-accounts";
import { useReviewAutosave } from "@/hooks/use-review-autosave";
import { authClient } from "@/lib/auth-client";
import {
	invalidateTradeQueries,
	QueryKey,
	showSavedNote,
} from "@/lib/query-keys";
import { type RevisionedFields, reviewDraftKey } from "@/lib/review-draft";
import { joinNote, splitNote } from "@/lib/trade-note";
import {
	getTradeReviewAnnotation,
	saveTradeReviewAnnotation,
} from "@/server/tradeReviewActions";
import { TradeReviewStatus } from "./trade-review-status";

type Annotation = Awaited<ReturnType<typeof getTradeReviewAnnotation>>;

/** The note of a trade, and its review state in the bar of the page. */
export function TradeReviewAnnotation({
	tradeId,
	reviewBar,
	actions,
	children,
}: {
	tradeId: number;
	/** The sticky bar for the review state. A page that finishes the review of the whole day has none. */
	reviewBar?: HTMLElement | null;
	/** Next to the review button. */
	actions?: ReactNode;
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
					<p className="text-sm font-medium">Your note</p>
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
			actions={actions}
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
	actions,
	children,
}: {
	userId: string;
	portfolioId: number;
	tradeId: number;
	annotation: Annotation;
	reviewBar?: HTMLElement | null;
	actions?: ReactNode;
	children: ReactNode;
}) {
	const queryClient = useQueryClient();
	const [hasEdited, setHasEdited] = useState(false);
	const scope = { portfolioId, id: tradeId };
	const reload = useCallback(
		() => getTradeReviewAnnotation({ data: { portfolioId, id: tradeId } }),
		[portfolioId, tradeId],
	);
	const save = async (draft: RevisionedFields<{ notes: string }>) => {
		const result = await saveTradeReviewAnnotation({
			data: {
				...scope,
				expectedRevision: draft.revision,
				notes: draft.fields.notes,
				review: "KEEP",
			},
		}).catch(async (error: unknown) => {
			// The trader can come back to a trade while its first save still runs. Then
			// the draft goes twice, and the second save finds its own text.
			const stored = await reload().catch(() => null);
			if (stored?.fields.notes === draft.fields.notes) return stored;
			throw error;
		});
		// A trade that is not on the page does not read again until the trader returns.
		const queryKey = [
			QueryKey.TradeReviewAnnotation,
			userId,
			portfolioId,
			tradeId,
		];
		await queryClient.cancelQueries({ queryKey });
		queryClient.setQueryData<Annotation>(queryKey, (cached) =>
			cached && cached.revision <= result.revision
				? {
						...cached,
						revision: result.revision,
						fields: result.fields,
					}
				: cached,
		);
		showSavedNote(queryClient, {
			tradeId,
			notes: result.fields.notes,
			revision: result.revision,
		});
		return result;
	};
	const autosave = useReviewAutosave(
		reviewDraftKey(userId, portfolioId, `trade:${tradeId}`),
		annotation,
		save,
		reload,
	);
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
				<label className="block text-sm font-medium" htmlFor={noteId}>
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
						onClick={() => navigator.clipboard.writeText(autosave.fields.notes)}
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
					>
						{actions}
					</TradeReviewStatus>,
					reviewBar,
				)}
		</div>
	);
}
