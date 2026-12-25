import {
	type QueryClient,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";
import { useReviewAutosave } from "@/hooks/use-review-autosave";
import { QueryKey } from "@/lib/query-keys";
import {
	type ReviewFields,
	ReviewKind,
	ReviewStatus,
	reviewClock,
} from "@/lib/review";
import {
	type RevisionedFields,
	reviewDraftKey,
	sameReviewFields,
} from "@/lib/review-draft";
import {
	answerReviewPromise,
	getReviewPeriod,
	reopenReviewPeriod,
	saveReviewPeriod,
} from "@/server/reviewActions";

export type Review = Awaited<ReturnType<typeof getReviewPeriod>>;

export type ReviewScope = {
	userId: string;
	portfolioId: number;
	kind: ReviewKind;
};

const POLL_MS = 100;
const POLLS = 50;

export const reviewPeriodKey = (
	{ userId, portfolioId, kind }: Partial<ReviewScope>,
	start: string,
) => [QueryKey.ReviewPeriod, userId, portfolioId, kind, start];

function editableFields(review: Review): ReviewFields {
	return {
		intent: review.fields.intent,
		execution: review.fields.execution,
		lesson: review.fields.lesson,
		nextAction: review.fields.nextAction,
		notes: review.fields.notes,
		commitmentReflection: review.fields.commitmentReflection,
	};
}

function hasStoredDraft(key: string) {
	try {
		return localStorage.getItem(key) !== null;
	} catch {
		return false;
	}
}

/** A finished review freezes the notes and the mistakes, so the last ones must arrive first. */
async function waitForTradeSaves(queryClient: QueryClient, noteKeys: string[]) {
	for (let poll = 0; poll < POLLS; poll++) {
		const areNotesSaved = !noteKeys.some(hasStoredDraft);
		// The mutation that finishes the review counts as one.
		if (areNotesSaved && queryClient.isMutating() <= 1) return;
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
	throw new Error(
		"A note or a mistake on a trade is not saved yet. Save it, then finish the review.",
	);
}

/** The text, the answer to the last promise, and the state of one review. */
export function useReviewEditor(review: Review, scope: ReviewScope) {
	const { userId, portfolioId, kind } = scope;
	const queryClient = useQueryClient();
	const start = review.window.periodStart;
	const queryKey = reviewPeriodKey(scope, start);
	const isComplete = review.period?.status === ReviewStatus.Complete;

	const reload = useCallback(async () => {
		const fresh = await getReviewPeriod({ data: { portfolioId, kind, start } });
		return { revision: fresh.revision, fields: editableFields(fresh) };
	}, [portfolioId, kind, start]);

	const save = async (draft: RevisionedFields<ReviewFields>) => {
		const saved = await saveReviewPeriod({
			data: {
				portfolioId,
				kind,
				start,
				fields: draft.fields,
				expectedRevision: draft.revision,
				complete: false,
			},
		}).catch(async (error: unknown) => {
			// Another day and back sends the same text twice. The second one is not a conflict.
			const stored = await reload().catch(() => null);
			if (stored && sameReviewFields(stored.fields, draft.fields))
				return stored;
			throw error;
		});
		// Another day and back must open on this text, not on the text from before it.
		// A read that started before this save would put the old text back.
		const wasReading = queryClient.isFetching({ queryKey }) > 0;
		await queryClient.cancelQueries({ queryKey });
		queryClient.setQueryData<Review>(queryKey, (cached) =>
			cached && cached.revision <= saved.revision
				? {
						...cached,
						revision: saved.revision,
						fields: { ...cached.fields, ...saved.fields },
					}
				: cached,
		);
		if (wasReading) void queryClient.invalidateQueries({ queryKey });
		// The first save creates the draft, so a day with no trades gets a row.
		if (draft.revision === 0)
			void queryClient.invalidateQueries({ queryKey: [QueryKey.ReviewList] });
		return saved;
	};
	const autosave = useReviewAutosave(
		reviewDraftKey(userId, portfolioId, `${kind}:${start}`),
		{ revision: review.revision, fields: editableFields(review) },
		save,
		reload,
	);

	const refresh = (keys: QueryKey[]) =>
		Promise.all(
			keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
		);

	const finish = useMutation({
		mutationFn: async () => {
			const settled = await autosave.settle();
			if (settled.status !== "saved")
				throw new Error("Your text is not saved yet. Save it, then finish.");
			await waitForTradeSaves(
				queryClient,
				// The review of a week does not show the notes.
				kind === ReviewKind.Daily
					? review.sources.trades.map(({ id }) =>
							reviewDraftKey(userId, portfolioId, `trade:${id}`),
						)
					: [],
			);
			return saveReviewPeriod({
				data: {
					portfolioId,
					kind,
					start,
					fields: settled.fields,
					expectedRevision: settled.revision,
					complete: true,
					day: reviewClock(review.window),
				},
			});
		},
		onSuccess: () =>
			refresh([
				QueryKey.ReviewPeriod,
				QueryKey.ReviewList,
				QueryKey.Trades,
				QueryKey.Onboarding,
			]),
	});

	const reopen = useMutation({
		mutationFn: (id: number) =>
			reopenReviewPeriod({
				data: { portfolioId, id, expectedRevision: review.revision },
			}),
		onSuccess: () =>
			refresh([
				QueryKey.ReviewPeriod,
				QueryKey.ReviewList,
				QueryKey.Trades,
				QueryKey.Onboarding,
			]),
	});

	const answer = useMutation({
		mutationFn: ({
			promiseReviewId,
			kept,
		}: {
			promiseReviewId: number;
			kept: boolean | null;
		}) =>
			answerReviewPromise({
				data: { portfolioId, review: { kind, start }, promiseReviewId, kept },
			}),
		onSuccess: ({ kept }) => {
			queryClient.setQueryData<Review>(
				queryKey,
				(cached) => cached && { ...cached, commitmentKept: kept },
			);
			return refresh([QueryKey.ReviewPeriod, QueryKey.ReviewList]);
		},
	});

	// Offline, the review is not finished yet, so the trader can keep writing.
	const isFinishing = finish.isPending && !finish.isPaused;
	return { isComplete, isFinishing, autosave, finish, reopen, answer };
}

export type ReviewEditorState = ReturnType<typeof useReviewEditor>;
