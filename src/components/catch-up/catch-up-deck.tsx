import { useState } from "react";
import { useAboveKeyboard } from "@/hooks/use-above-keyboard";
import type { CatchUpScope } from "@/hooks/use-catch-up";
import { useCatchUpDeck } from "@/hooks/use-catch-up-deck";
import { useDeckKeys } from "@/hooks/use-deck-keys";
import { useTradeCandles } from "@/hooks/use-trade-candles";
import { answerIn, type CatchUpRound } from "@/lib/catch-up";
import { catchUpKey, useCatchUpStore } from "@/lib/catch-up-store";
import { traderNote } from "@/lib/trade-note";
import type { CatchUpRoundData, CatchUpTrade } from "@/server/catchUpActions";
import { CatchUpBar } from "./catch-up-bar";
import { CatchUpCard } from "./catch-up-card";
import { CatchUpEnd } from "./catch-up-end";
import { AnswerButtons, CatchUpFoot } from "./catch-up-foot";
import { ResultStrip } from "./result-strip";

/** A finger does not move the page. A part that scrolls does not take this over, so it has its own rule. */
export const DECK_CLASS =
	"group/deck touch-pinch-zoom relative flex h-dvh flex-col overflow-hidden overscroll-none bg-background pt-[env(safe-area-inset-top)]";
export const STAGE_CLASS =
	"relative mx-4 mt-1 mb-5 min-h-0 w-[calc(100%-32px)] max-w-[520px] flex-1 self-center";

/** The candles of the card after the next one, so a fast trader does not wait. */
function Preload({ trade }: { trade: CatchUpTrade }) {
	useTradeCandles(trade);
	return null;
}

export function CatchUpDeck({
	scope,
	data,
	loadedAt,
	round,
}: {
	scope: CatchUpScope;
	data: CatchUpRoundData;
	loadedAt: number;
	round: CatchUpRound;
}) {
	const { cards, mistakes } = data;
	const state = useCatchUpDeck(scope, cards, round);
	const { front, next, afterNext, isWriting, leftCount } = state;
	const [notePlace, setNotePlace] = useState<HTMLElement | null>(null);
	const say = useCatchUpStore((store) => store.say);
	useDeckKeys(state);
	useAboveKeyboard(state.deck);

	const bars = cards.map(({ id, netPnl, notes }) => ({
		id,
		result: Number(netPnl ?? 0),
		answer: answerIn(round, id),
		isNow: id === front?.id,
		hasNote: Boolean(
			id in round.said ? round.said[id].note : traderNote(notes),
		),
	}));
	return (
		<div ref={state.deck} className={DECK_CLASS}>
			<CatchUpBar onUndo={state.undo} canUndo={state.canUndo && !isWriting}>
				{front ? (
					<>
						<ResultStrip bars={bars} />
						<span>{leftCount} left</span>
					</>
				) : (
					<span>Catch up</span>
				)}
			</CatchUpBar>
			{front ? (
				<>
					<main ref={state.stage} className={STAGE_CLASS}>
						<h1 tabIndex={-1} className="sr-only">
							Catch up
						</h1>
						{[front, next].map(
							(trade) =>
								trade && (
									<CatchUpCard
										key={trade.id}
										ref={trade === front ? state.card : undefined}
										trade={trade}
										roundLoadedAt={loadedAt}
										userId={scope.userId}
										mistakeOrder={mistakes}
										isFront={trade === front}
										failure={round.failures[trade.id]}
										isWriting={isWriting}
										notePlace={notePlace}
										onWrite={state.write}
										onWritten={(said) => {
											say(
												catchUpKey(scope.userId, scope.portfolioId),
												trade.id,
												said,
											);
											state.stopWriting();
										}}
										swipeHandlers={state.swipeHandlers}
									/>
								),
						)}
					</main>
					{afterNext && <Preload key={afterNext.id} trade={afterNext} />}
					<CatchUpFoot>
						<div ref={setNotePlace} />
						{!isWriting && <AnswerButtons onAnswer={state.give} />}
					</CatchUpFoot>
				</>
			) : (
				<CatchUpEnd scope={scope} data={data} round={round} bars={bars} />
			)}
			<div aria-live="polite" className="sr-only">
				{state.news}
			</div>
		</div>
	);
}
