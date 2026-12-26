import { useIsMutating } from "@tanstack/react-query";

/** The first part of the key of each save that Catch up sends. */
export const ANSWER_WRITE = "catch-up-write";

/** True while an answer about this trade, or about any trade, is on its way. */
export const useIsAnswerPending = (tradeId?: number) =>
	useIsMutating({
		mutationKey:
			tradeId === undefined ? [ANSWER_WRITE] : [ANSWER_WRITE, tradeId],
	}) > 0;
