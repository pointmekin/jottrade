import { Check, Clock, RotateCcw } from "lucide-react";
import { type ComponentProps, useRef, useState } from "react";
import { ResultStrip } from "@/components/catch-up/result-strip";
import { mistakeClass } from "@/components/journal/mistake-class";
import { TraderNote } from "@/components/trader-note";
import { Button } from "@/components/ui/button";
import { CardPart, useSwipe } from "@/hooks/use-swipe";
import {
	answerOf,
	behindOpacity,
	behindPose,
	CatchUpAnswer,
	DIRECTION_OF,
	type Direction,
	frontPose,
} from "@/lib/catch-up";
import { TRADE_SIDE_LABEL, TradeSide } from "@/lib/trade";
import { rText } from "@/lib/trade-story";
import { cn } from "@/lib/utils";
import { MiniChart } from "./mini-chart";
import { Result } from "./mock-parts";

const CARDS = [
	{
		id: 1,
		symbol: "XAUUSD",
		side: TradeSide.Long,
		when: "Fri 13:30, held 2 h",
		netPnl: 264.6,
		r: 2.2,
		note: "Sat on my hands until the news was out.",
	},
	{
		id: 2,
		symbol: "BTCUSDT",
		side: TradeSide.Short,
		when: "Fri 09:47, held 11 min",
		netPnl: -118.05,
		r: -1,
		note: "Bored. There was no setup here.",
	},
	{
		id: 3,
		symbol: "EURUSD",
		side: TradeSide.Long,
		when: "Fri 08:12, held 48 min",
		netPnl: 132.4,
		r: 1.1,
		note: "Waited for the retest. It came.",
	},
	{
		id: 4,
		symbol: "USTEC",
		side: TradeSide.Short,
		when: "Thu 21:05, held 6 min",
		netPnl: -96.3,
		r: -0.8,
		note: "Wanted the money back from the last one.",
	},
];
const MISTAKES = ["Chased", "Revenge trading", "Moved stop", "Early exit"];

type Card = (typeof CARDS)[number];

const MOVING =
	"group-data-moving/deck:duration-[220ms] group-data-moving/deck:ease-smooth";
const SAY =
	"absolute top-[42%] flex h-11 items-center gap-2 rounded-md border border-edge bg-background px-3.5 text-lg font-medium";

function SwipeLabels() {
	return (
		<div
			aria-hidden
			data-card-part={CardPart.Labels}
			className={cn(
				"pointer-events-none absolute inset-0 z-10 opacity-0 group-data-moving/deck:transition-opacity",
				MOVING,
			)}
		>
			<div
				className={cn(
					SAY,
					"left-4 group-not-data-[side=right]/deck:invisible group-data-[armed=right]/deck:bg-primary group-data-[armed=right]/deck:text-primary-foreground",
				)}
			>
				<Check strokeWidth={1.5} className="size-4" />
				Reviewed
			</div>
			<div
				className={cn(
					SAY,
					"right-4 group-not-data-[side=left]/deck:invisible group-data-[armed=left]/deck:bg-primary group-data-[armed=left]/deck:text-primary-foreground",
				)}
			>
				<Clock strokeWidth={1.5} className="size-4" />
				Later
			</div>
		</div>
	);
}

function DeckCard({
	card,
	isFront,
	handlers,
}: {
	card: Card;
	isFront: boolean;
	handlers: ComponentProps<"article">;
}) {
	const [mistakes, setMistakes] = useState<string[]>([]);
	return (
		<article
			aria-label={`${card.symbol} ${TRADE_SIDE_LABEL[card.side]}`}
			inert={!isFront}
			style={isFront ? frontPose() : behindPose()}
			className={cn(
				"absolute inset-0 origin-bottom touch-pan-y rounded-lg border border-edge bg-card group-data-moving/deck:transition-[transform,opacity]",
				MOVING,
				isFront ? "z-10 cursor-grab select-none active:cursor-grabbing" : "z-0",
			)}
			{...(isFront ? handlers : undefined)}
		>
			<div
				data-card-part={CardPart.Content}
				className={cn(
					"flex h-full flex-col gap-3 p-3.5 text-sm group-data-moving/deck:transition-opacity",
					MOVING,
				)}
				style={{ opacity: isFront ? 1 : behindOpacity() }}
			>
				<div>
					<h3 className="text-xl font-medium">{card.symbol}</h3>
					<p className="text-muted-foreground">
						{`${TRADE_SIDE_LABEL[card.side]}, ${card.when}`}
					</p>
					<p className="mt-1 flex items-baseline gap-2">
						<Result
							value={card.netPnl}
							className="text-3xl font-medium tracking-[-0.02em]"
						/>
						<span className="text-muted-foreground">{rText(card.r)}</span>
					</p>
				</div>
				<MiniChart isFlipped={card.netPnl < 0} />
				<fieldset>
					<legend className="font-medium">Did you make a mistake?</legend>
					<div className="mt-2 flex flex-wrap gap-1.5">
						{MISTAKES.map((name) => {
							const isChosen = mistakes.includes(name);
							return (
								<button
									key={name}
									type="button"
									aria-pressed={isChosen}
									className={cn(
										mistakeClass(isChosen),
										"pointer-coarse:h-9 pointer-coarse:px-2.5",
									)}
									onClick={() =>
										setMistakes(
											isChosen
												? mistakes.filter((each) => each !== name)
												: [...mistakes, name],
										)
									}
								>
									{name}
								</button>
							);
						})}
					</div>
				</fieldset>
				<div>
					<p className="mb-2 font-medium">Your note</p>
					<TraderNote>{card.note}</TraderNote>
				</div>
			</div>
			{isFront && <SwipeLabels />}
		</article>
	);
}

/** Catch up, with the swipe of the app. Nothing here is saved. */
export function Deck() {
	const deck = useRef<HTMLDivElement>(null);
	const stage = useRef<HTMLDivElement>(null);
	const isBusy = useRef(false);
	const [answers, setAnswers] = useState<CatchUpAnswer[]>([]);
	const cards = CARDS.slice(answers.length, answers.length + 2);

	const give = (direction: Direction) => {
		if (isBusy.current || cards.length === 0) return;
		isBusy.current = true;
		swipe.leave(direction, () => {
			setAnswers((given) => [...given, answerOf(direction)]);
			swipe.rest();
			isBusy.current = false;
		});
	};
	const swipe = useSwipe(deck, stage, {
		isLocked: () => isBusy.current,
		onSwipe: give,
	});
	const bars = CARDS.map(({ id, netPnl }, index) => ({
		id,
		result: netPnl,
		answer: answers[index],
		isNow: index === answers.length,
		hasNote: true,
	}));

	return (
		<div
			ref={deck}
			className="group/deck flex min-h-0 flex-1 flex-col px-3 pb-3"
		>
			<div className="flex flex-col items-center pb-2 text-xs text-muted-foreground">
				<ResultStrip bars={bars} />
				<output>
					{cards.length === 0
						? "All done"
						: `${CARDS.length - answers.length} left`}
				</output>
			</div>
			<div ref={stage} className="relative mb-4 min-h-0 flex-1">
				{cards.length === 0 && (
					<div className="flex h-full flex-col items-center justify-center gap-4 text-center">
						<p className="text-2xl font-medium">That was all of them.</p>
						<p className="max-w-52 text-base text-muted-foreground">
							In the app, each trade you mark as reviewed joins the review of
							its day.
						</p>
						<Button variant="outline" onClick={() => setAnswers([])}>
							<RotateCcw aria-hidden strokeWidth={1.5} />
							Again
						</Button>
					</div>
				)}
				{cards.map((card, index) => (
					<DeckCard
						key={card.id}
						card={card}
						isFront={index === 0}
						handlers={swipe.handlers}
					/>
				))}
			</div>
			<div className="grid grid-cols-[1fr_1.5fr] gap-2">
				<Button
					variant="outline"
					className="h-12 text-base font-medium"
					disabled={cards.length === 0}
					onClick={() => give(DIRECTION_OF[CatchUpAnswer.Later])}
				>
					<Clock aria-hidden strokeWidth={1.5} />
					Later
				</Button>
				<Button
					className="h-12 text-base"
					disabled={cards.length === 0}
					onClick={() => give(DIRECTION_OF[CatchUpAnswer.Reviewed])}
				>
					<Check aria-hidden strokeWidth={1.5} />
					Reviewed
				</Button>
			</div>
		</div>
	);
}
