import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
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
import { cn } from "@/lib/utils";
import {
	getTradeReviewAnnotation,
	saveTradeReviewAnnotation,
} from "@/server/tradeReviewActions";

type Annotation = Awaited<ReturnType<typeof getTradeReviewAnnotation>>;
export function TradeReviewAnnotation({ tradeId }: { tradeId: number }) {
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
			<p role="alert">
				Your note could not be loaded.{" "}
				<Button variant="outline" onClick={() => query.refetch()}>
					Retry
				</Button>
			</p>
		);
	if (!query.data || !userId || !portfolioId)
		return (
			<div aria-busy="true">
				<p className="text-sm text-muted-foreground">Your note</p>
				<Skeleton className="mt-1 h-24 w-full" />
			</div>
		);
	return (
		<AnnotationEditor
			key={`${userId}:${portfolioId}:${tradeId}`}
			userId={userId}
			portfolioId={portfolioId}
			tradeId={tradeId}
			annotation={query.data}
		/>
	);
}
function AnnotationEditor({
	userId,
	portfolioId,
	tradeId,
	annotation,
}: {
	userId: string;
	portfolioId: number;
	tradeId: number;
	annotation: Annotation;
}) {
	const queryClient = useQueryClient();
	// Read once, so the box does not disappear while the first words are typed.
	const [wasWritten] = useState(annotation.fields.notes !== "");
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
		mutationFn: () =>
			saveTradeReviewAnnotation({
				data: {
					...scope,
					expectedRevision: autosave.revision,
					notes: autosave.fields.notes,
					review: annotation.reviewed ? "REOPEN" : "COMPLETE",
					expectedFingerprint: annotation.fingerprint,
				},
			}),
		onSuccess: () => invalidateTradeQueries(queryClient),
	});
	return (
		<section className="space-y-2" aria-label="Your note">
			<label
				className="block text-sm text-muted-foreground"
				htmlFor={`trade-notes-${tradeId}`}
			>
				Your note
			</label>
			<Textarea
				id={`trade-notes-${tradeId}`}
				value={autosave.fields.notes}
				maxLength={20000}
				className={cn(
					"min-h-24",
					wasWritten &&
						"min-h-16 border-transparent bg-transparent hover:border-input",
				)}
				placeholder="What did you see, and what did you do?"
				onChange={(event) => {
					setHasEdited(true);
					autosave.edit({ notes: event.target.value });
				}}
				onBlur={() => {
					void autosave.flush();
				}}
			/>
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
			<div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
				<span>{annotation.reviewed ? "Reviewed" : "Not reviewed yet"}</span>
				<Button
					variant="ghost"
					size="sm"
					className="-mr-[7px]"
					disabled={autosave.status !== "saved" || review.isPending}
					onClick={() => review.mutate()}
				>
					{annotation.reviewed ? "Mark unreviewed" : "Mark reviewed"}
				</Button>
			</div>
			{review.isError && (
				<p role="alert" className="text-sm text-warning">
					{review.error.message}
				</p>
			)}
		</section>
	);
}
