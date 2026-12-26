import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CatchUpScope } from "@/hooks/use-catch-up";
import {
	type AnsweredCard,
	useCatchUpAnswers,
} from "@/hooks/use-catch-up-answers";
import { useLatest } from "@/hooks/use-latest";
import { useSwipe } from "@/hooks/use-swipe";
import {
	answerIn,
	answerOf,
	CatchUpAnswer,
	type CatchUpRound,
	DIRECTION_OF,
	type Direction,
	type Said,
} from "@/lib/catch-up";
import {
	catchUpKey,
	useCatchUpDevice,
	useCatchUpStore,
} from "@/lib/catch-up-store";
import type { CatchUpTrade } from "@/server/catchUpActions";

/** What the deck asks from the card in front. */
export type CardHandle = {
	/** The card is null when the trade is not in the journal any more. */
	take: () => { card: AnsweredCard | null; said: Said };
	/** By its place in the list of mistakes, from 0. */
	toggleMistake: (place: number) => void;
};

/** One card in front, two answers and Undo. The buttons, the keys and the swipe all come here. */
export function useCatchUpDeck(
	{ userId, portfolioId }: CatchUpScope,
	cards: CatchUpTrade[],
	round: CatchUpRound,
) {
	const key = catchUpKey(userId, portfolioId);
	const answers = useCatchUpAnswers(key);
	const {
		answer: store,
		undo: takeBack,
		setIsShown,
	} = useCatchUpStore.getState();
	const { keepForLater, forgetLater, learnSwipe } = useCatchUpDevice.getState();
	const deck = useRef<HTMLDivElement>(null);
	const stage = useRef<HTMLDivElement>(null);
	const card = useRef<CardHandle>(null);
	const isLeaving = useRef(false);
	const comesFrom = useRef<Direction | null>(null);
	const [isWriting, setIsWriting] = useState(false);
	/** Stays in front when an older card comes back. */
	const [pinnedId, setPinnedId] = useState<number>();
	const [news, setNews] = useState("");

	const waiting = cards.filter(({ id }) => answerIn(round, id) === undefined);
	const front = waiting.find(({ id }) => id === pinnedId) ?? waiting[0];
	const [next, afterNext] = waiting.filter((one) => one !== front);

	const commit = (
		trade: CatchUpTrade,
		answer: CatchUpAnswer,
		{ card: answered, said }: ReturnType<CardHandle["take"]>,
	) => {
		const isReviewed = answer === CatchUpAnswer.Reviewed;
		store(key, trade.id, answer, said);
		learnSwipe();
		if (isReviewed) forgetLater(key, trade.id);
		else keepForLater(key, trade.id);
		if (answered && isReviewed) answers.review(answered);
		if (answered && !isReviewed) answers.keep(answered);
		setNews(
			`${trade.symbol} ${isReviewed ? "reviewed" : "kept for later"}. ${waiting.length - 1} left.`,
		);
	};
	const give = (answer: CatchUpAnswer) => {
		if (isLeaving.current || isWriting || !front || !card.current) return;
		const taken = card.current.take();
		isLeaving.current = true;
		swipe.leave(DIRECTION_OF[answer], () => {
			isLeaving.current = false;
			commit(front, answer, taken);
		});
	};
	const swipe = useSwipe(deck, stage, {
		isLocked: () => isLeaving.current || isWriting,
		onSwipe: (direction) => give(answerOf(direction)),
	});
	const undo = () => {
		const last = round.answers.at(-1);
		if (!last || isLeaving.current || isWriting) return;
		comesFrom.current = DIRECTION_OF[last.answer];
		const wasReviewed = last.answer === CatchUpAnswer.Reviewed;
		setPinnedId(last.tradeId);
		takeBack(key);
		answers.undo(last.tradeId, portfolioId, wasReviewed);
		if (!wasReviewed) forgetLater(key, last.tradeId);
		const trade = cards.find(({ id }) => id === last.tradeId);
		setNews(`${trade?.symbol} is back.`);
	};
	const write = () => {
		if (isLeaving.current || !front) return;
		setPinnedId(front.id);
		setIsWriting(true);
	};

	// Another card is in front now, so the deck rests, or the card comes back in.
	const placeFront = useLatest((id: number | undefined) => {
		const from = id === undefined ? null : comesFrom.current;
		comesFrom.current = null;
		if (from) swipe.enter(from);
		else swipe.rest();
	});
	const frontId = front?.id;
	useLayoutEffect(() => placeFront.current(frontId), [frontId, placeFront]);
	useEffect(() => {
		setIsShown(true);
		return () => setIsShown(false);
	}, [setIsShown]);

	return {
		deck,
		stage,
		card,
		front,
		next,
		afterNext,
		leftCount: waiting.length,
		canUndo: round.answers.length > 0,
		isWriting,
		news,
		give,
		undo,
		write,
		stopWriting: () => setIsWriting(false),
		swipeHandlers: swipe.handlers,
	};
}

export type CatchUpDeck = ReturnType<typeof useCatchUpDeck>;
