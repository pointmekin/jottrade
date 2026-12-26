import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAccounts } from "@/hooks/use-accounts";
import { useIsAnswerPending } from "@/hooks/use-is-answer-pending";
import type { NoteFields } from "@/hooks/use-trade-note";
import { authClient } from "@/lib/auth-client";
import {
	answerIn,
	CATCH_UP,
	CatchUpAnswer,
	type CatchUpRound,
} from "@/lib/catch-up";
import {
	catchUpKey,
	laterIds,
	roundIn,
	useCatchUpDevice,
	useCatchUpStore,
} from "@/lib/catch-up-store";
import { QueryKey } from "@/lib/query-keys";
import type { RevisionedFields } from "@/lib/review-draft";
import { deviceClock } from "@/lib/trading-day";
import {
	type CatchUpRoundData,
	type CatchUpTrade,
	getCatchUpCard,
	getCatchUpEnd,
	getCatchUpNext,
	getCatchUpRound,
} from "@/server/catchUpActions";

export type CatchUpScope = { userId: string; portfolioId: number };

const HOUR_MS = 3_600_000;

/** Ten trades that do not change until the round ends. New ones wait for the next round. */
export function useCatchUpRound(scope: CatchUpScope) {
	const key = catchUpKey(scope.userId, scope.portfolioId);
	const round = useCatchUpStore(({ rounds }) => roundIn(rounds, key));
	const queryKey = [QueryKey.CatchUp, key, round.id];
	const isLoaded = useQueryClient().getQueryData(queryKey) !== undefined;
	const isAnswerPending = useIsAnswerPending();
	const query = useQuery({
		queryKey,
		// A trade with an answer on its way still waits in the journal, so it would come again.
		enabled: isLoaded || !isAnswerPending,
		queryFn: () =>
			getCatchUpRound({
				data: {
					portfolioId: scope.portfolioId,
					later: laterIds(key),
					timeZone: deviceClock().timeZone,
				},
			}),
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: HOUR_MS,
	});
	return { key, round, query };
}

/** The trades that a new round of the active account starts with. */
export function useCatchUpNext() {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	const portfolioId = activeAccount?.id;
	const isKnown = userId !== undefined && portfolioId !== undefined;
	const later = useCatchUpDevice((state) =>
		isKnown ? state.later[catchUpKey(userId, portfolioId)] : undefined,
	);
	return useQuery({
		queryKey: [QueryKey.ReviewQueue, userId, portfolioId, "next", later],
		queryFn: () =>
			getCatchUpNext({
				data: {
					portfolioId: portfolioId as number,
					later: later ?? [],
					timeZone: deviceClock().timeZone,
				},
			}),
		enabled: isKnown,
	});
}

/** Ends with the id, so a saved mistake reaches the card as it reaches the trade page. */
export const cardQueryKey = (tradeId: number) => [
	QueryKey.Trade,
	CATCH_UP,
	tradeId,
];

type StoredCard = Awaited<ReturnType<typeof getCatchUpCard>>;

/** The card as the journal has it now. It starts with the trade of the round, so it shows at once. */
export function useCatchUpCard(trade: CatchUpTrade, roundLoadedAt: number) {
	return useQuery<StoredCard>({
		queryKey: cardQueryKey(trade.id),
		queryFn: () =>
			getCatchUpCard({
				data: { portfolioId: trade.portfolioId, id: trade.id },
			}),
		initialData: trade,
		initialDataUpdatedAt: roundLoadedAt,
	});
}

/** The next edit must send the revision that this save made. */
export function useStoreNote() {
	const queryClient = useQueryClient();
	return useCallback(
		(tradeId: number, { revision, fields }: RevisionedFields<NoteFields>) =>
			queryClient.setQueryData<StoredCard>(
				cardQueryKey(tradeId),
				(card) =>
					card && {
						...card,
						annotationRevision: revision,
						notes: fields.notes,
					},
			),
		[queryClient],
	);
}

const reviewedDays = (cards: CatchUpTrade[], round: CatchUpRound) => {
	return [
		...new Set(
			cards
				.filter(({ id }) => answerIn(round, id) === CatchUpAnswer.Reviewed)
				.map((card) => card.day),
		),
	];
};

/** What to do after a round. It reads when the last answer is saved. */
export function useCatchUpEnd(
	{ userId, portfolioId }: CatchUpScope,
	{ cards, lastId }: CatchUpRoundData,
	round: CatchUpRound,
	isSaved: boolean,
) {
	const key = catchUpKey(userId, portfolioId);
	const days = reviewedDays(cards, round);
	return useQuery({
		// A trade that changes also changes this, as it changes the queue.
		queryKey: [QueryKey.ReviewQueue, userId, portfolioId, CATCH_UP, round.id],
		queryFn: () =>
			getCatchUpEnd({
				data: {
					portfolioId,
					later: laterIds(key),
					timeZone: deviceClock().timeZone,
					lastId,
					days,
				},
			}),
		enabled: isSaved,
		staleTime: 0,
		gcTime: 0,
	});
}
