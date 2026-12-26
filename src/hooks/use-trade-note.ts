import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useReviewAutosave } from "@/hooks/use-review-autosave";
import { QueryKey, showSavedNote } from "@/lib/query-keys";
import { type RevisionedFields, reviewDraftKey } from "@/lib/review-draft";
import {
	getTradeReviewAnnotation,
	saveTradeReviewAnnotation,
} from "@/server/tradeReviewActions";

export type NoteFields = { notes: string };
type SavedNote = RevisionedFields<NoteFields>;
type Annotation = Awaited<ReturnType<typeof getTradeReviewAnnotation>>;

/** The note of a trade. It saves itself, and keeps a draft on the device until it is saved. */
export function useTradeNote(
	{
		userId,
		portfolioId,
		tradeId,
	}: { userId: string; portfolioId: number; tradeId: number },
	server: SavedNote,
	onSaved?: (note: SavedNote) => void,
) {
	const queryClient = useQueryClient();
	const reload = useCallback(
		() => getTradeReviewAnnotation({ data: { portfolioId, id: tradeId } }),
		[portfolioId, tradeId],
	);
	const save = async (draft: SavedNote) => {
		const result = await saveTradeReviewAnnotation({
			data: {
				portfolioId,
				id: tradeId,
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
		onSaved?.(result);
		showSavedNote(queryClient, {
			tradeId,
			notes: result.fields.notes,
			revision: result.revision,
		});
		return result;
	};
	return useReviewAutosave(
		reviewDraftKey(userId, portfolioId, `trade:${tradeId}`),
		server,
		save,
		reload,
	);
}
