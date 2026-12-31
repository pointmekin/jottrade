import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useStoreNote } from "@/hooks/use-catch-up";
import { ANSWER_WRITE } from "@/hooks/use-is-answer-pending";
import { tradeWriteScope } from "@/hooks/use-trade-mistakes";
import type { NoteFields } from "@/hooks/use-trade-note";
import { roundIn, useCatchUpStore } from "@/lib/catch-up-store";
import { invalidateTradeQueries } from "@/lib/query-keys";
import type { AutosaveState } from "@/lib/review-autosave";
import type { RevisionedFields } from "@/lib/review-draft";
import {
	getTradeReviewAnnotation,
	saveTradeReviewAnnotation,
} from "@/server/tradeReviewActions";

const Write = { Review: "review", Keep: "keep", Reopen: "reopen" } as const;
type Write = (typeof Write)[keyof typeof Write];

const writeKey = (tradeId: number, kind: Write) => [
	ANSWER_WRITE,
	tradeId,
	kind,
];

/** Takes back a write that did not start: offline, or behind another one. */
function cancelWaiting(
	queryClient: QueryClient,
	tradeId: number,
	kinds: Write[],
) {
	const cache = queryClient.getMutationCache();
	const waiting = kinds.flatMap((kind) =>
		cache
			.findAll({ mutationKey: writeKey(tradeId, kind), status: "pending" })
			.filter((mutation) => mutation.state.isPaused),
	);
	for (const mutation of waiting) cache.remove(mutation);
	return waiting.length > 0;
}

/**
 * An Undo saves after its card can leave with the next answer. Then the card has
 * the revision from before the Undo. A change by another device stays a conflict.
 */
function revisionAfterUndo(
	queryClient: QueryClient,
	tradeId: number,
	revision: number,
) {
	const undone = queryClient
		.getMutationCache()
		.findAll({
			mutationKey: writeKey(tradeId, Write.Reopen),
			status: "success",
		})
		.at(-1)?.state.data as RevisionedFields<NoteFields> | undefined;
	return undone?.revision === revision + 1 ? undone.revision : revision;
}

const isTradeChange = (message: string) => message.includes("changed");

function reasonOf(error: Error) {
	if (isTradeChange(error.message))
		return "This trade changed since you opened it. Look at it again, then answer.";
	return "Your answer was not saved. Check your connection, then answer again.";
}

type SettledNote = AutosaveState<NoteFields>;
type Settle = () => Promise<SettledNote>;

export type AnsweredCard = {
	id: number;
	portfolioId: number;
	fingerprint: string;
	/** Saves the note, and answers when nothing is on its way. */
	settle: Settle;
};

const NOTE_REASON: Partial<Record<SettledNote["status"], string>> = {
	conflict:
		"The note changed on another device. Choose which one to keep, then answer.",
	"storage-error":
		"Your note is not saved. Open the note and copy it, then try again.",
};

class NoteNotSaved extends Error {}

async function savedNote(settle: Settle) {
	const note = await settle();
	if (note.status !== "saved")
		throw new NoteNotSaved(
			NOTE_REASON[note.status] ??
				"Your note was not saved. Check your connection, then answer again.",
		);
	return note;
}

/**
 * Sends the answers of the deck. They run without the card, wait while the
 * device is offline, and one trade never has two at the same time.
 */
export function useCatchUpAnswers(roundKey: string) {
	const queryClient = useQueryClient();
	const storeNote = useStoreNote();

	const fail = (tradeId: number, roundId: number, error: Error) => {
		const { bringBack, isShown, rounds } = useCatchUpStore.getState();
		const reason =
			error instanceof NoteNotSaved ? error.message : reasonOf(error);
		const isSameRound = roundIn(rounds, roundKey).id === roundId;
		if (isSameRound) bringBack(roundKey, tradeId, reason);
		if (!isSameRound || !isShown) toast.error(`Catch up: ${reason}`);
	};

	const send = (
		tradeId: number,
		kind: Write,
		write: () => Promise<RevisionedFields<NoteFields>>,
	) => {
		const { id: roundId } = roundIn(
			useCatchUpStore.getState().rounds,
			roundKey,
		);
		void queryClient
			.getMutationCache()
			.build(queryClient, {
				mutationKey: writeKey(tradeId, kind),
				scope: tradeWriteScope(tradeId),
				mutationFn: write,
				onSuccess: (saved) => {
					storeNote(tradeId, saved);
					// Not awaited: the next answer does not wait for other numbers.
					if (kind !== Write.Keep) void invalidateTradeQueries(queryClient);
				},
				onError: (error: Error) => {
					void invalidateTradeQueries(queryClient);
					fail(tradeId, roundId, error);
				},
			})
			.execute(undefined)
			.catch(() => {});
	};

	return {
		review: ({ id, portfolioId, fingerprint, settle }: AnsweredCard) => {
			// The review from before Undo still stands.
			if (cancelWaiting(queryClient, id, [Write.Reopen])) return;
			send(id, Write.Review, async () => {
				const { revision, fields } = await savedNote(settle);
				return saveTradeReviewAnnotation({
					data: {
						portfolioId,
						id,
						expectedRevision: revisionAfterUndo(queryClient, id, revision),
						notes: fields.notes,
						review: "COMPLETE",
						expectedFingerprint: fingerprint,
					},
				});
			});
		},
		keep: ({ id, settle }: AnsweredCard) =>
			send(id, Write.Keep, () => savedNote(settle)),
		undo: (id: number, portfolioId: number, wasReviewed: boolean) => {
			const isCancelled = cancelWaiting(queryClient, id, [
				Write.Review,
				Write.Keep,
			]);
			if (isCancelled || !wasReviewed) return;
			send(id, Write.Reopen, async () => {
				const stored = await getTradeReviewAnnotation({
					data: { portfolioId, id },
				});
				return saveTradeReviewAnnotation({
					data: {
						portfolioId,
						id,
						expectedRevision: stored.revision,
						notes: stored.fields.notes,
						review: "REOPEN",
					},
				});
			});
		},
	};
}
