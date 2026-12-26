import { Check, Clock } from "lucide-react";
import {
	type ComponentProps,
	type Ref,
	useCallback,
	useImperativeHandle,
	useMemo,
	useRef,
} from "react";
import { useCatchUpCard, useStoreNote } from "@/hooks/use-catch-up";
import type { CardHandle } from "@/hooks/use-catch-up-deck";
import { useIsAnswerPending } from "@/hooks/use-is-answer-pending";
import { useOverflows } from "@/hooks/use-overflows";
import { CardPart } from "@/hooks/use-swipe";
import { useTradeMistakes } from "@/hooks/use-trade-mistakes";
import { type NoteFields, useTradeNote } from "@/hooks/use-trade-note";
import {
	behindOpacity,
	behindPose,
	frontPose,
	type Said,
	withMistakes,
} from "@/lib/catch-up";
import type { RevisionedFields } from "@/lib/review-draft";
import { joinMistakes, TRADE_SIDE_LABEL } from "@/lib/trade";
import { traderNote } from "@/lib/trade-note";
import { cn } from "@/lib/utils";
import type { CatchUpTrade } from "@/server/catchUpActions";
import { CardChart } from "./card-chart";
import { BrokenRules, CardFacts } from "./card-facts";
import { CardMistakes } from "./card-mistakes";
import { CardNote, NoteEditor } from "./card-note";

const MOVING_CLASS =
	"group-data-moving/deck:duration-[220ms] group-data-moving/deck:ease-smooth";
/** Where the cards rest. A swipe writes over these until the next card comes to the front. */
const FRONT = { card: frontPose(), content: { opacity: 1 } };
const BEHIND = { card: behindPose(), content: { opacity: behindOpacity() } };
const SAY_CLASS =
	"pointer-events-none absolute top-[42%] flex h-11 items-center gap-2 rounded-md border border-edge bg-background px-3.5 text-lg font-medium whitespace-nowrap";

/** What a swipe will do, on the card while the finger moves it. */
function SwipeLabels({ chosen }: { chosen: string[] }) {
	return (
		<div
			aria-hidden
			data-card-part={CardPart.Labels}
			className={cn(
				"pointer-events-none absolute inset-0 z-10 opacity-0 will-change-[opacity] group-data-moving/deck:transition-opacity",
				MOVING_CLASS,
			)}
		>
			<div
				className={cn(
					SAY_CLASS,
					"left-4 max-w-[calc(100%-2rem)] group-not-data-[side=right]/deck:invisible group-data-[armed=right]/deck:border-primary group-data-[armed=right]/deck:bg-primary group-data-[armed=right]/deck:text-primary-foreground",
				)}
			>
				<Check strokeWidth={1.5} className="size-4 shrink-0" />
				<span className="truncate">{withMistakes("Reviewed", chosen)}</span>
			</div>
			<div
				className={cn(
					SAY_CLASS,
					"right-4 group-not-data-[side=left]/deck:invisible group-data-[armed=left]/deck:border-primary group-data-[armed=left]/deck:bg-primary group-data-[armed=left]/deck:text-primary-foreground",
				)}
			>
				<Clock strokeWidth={1.5} className="size-4 shrink-0" />
				Later
			</div>
		</div>
	);
}

type CardProps = {
	trade: CatchUpTrade;
	roundLoadedAt: number;
	userId: string;
	mistakeOrder: string[];
	isFront: boolean;
	/** Why the card came back. */
	failure?: string;
	isWriting: boolean;
	/** Where the field of the note goes. */
	notePlace: HTMLElement | null;
	ref?: Ref<CardHandle>;
	onWrite: () => void;
	onWritten: (said: Said) => void;
	swipeHandlers: ComponentProps<"article">;
};

/** One trade. The card behind is the same card, so nothing loads when it comes to the front. */
export function CatchUpCard({
	trade: first,
	roundLoadedAt,
	userId,
	mistakeOrder,
	isFront,
	failure,
	isWriting,
	notePlace,
	ref,
	onWrite,
	onWritten,
	swipeHandlers,
}: CardProps) {
	const { data } = useCatchUpCard(first, roundLoadedAt);
	const trade = useMemo(() => ({ ...first, ...data }), [first, data]);
	const { id, portfolioId, annotationRevision, fingerprint } = trade;
	const notes = trade.notes ?? "";
	const stored = useMemo(
		() => ({ revision: annotationRevision, fields: { notes } }),
		[annotationRevision, notes],
	);
	const storeNote = useStoreNote();
	const onSaved = useCallback(
		(saved: RevisionedFields<NoteFields>) => storeNote(id, saved),
		[storeNote, id],
	);
	const note = useTradeNote(
		{ userId, portfolioId, tradeId: id },
		stored,
		onSaved,
	);
	const mistakes = useTradeMistakes(trade);
	const isPending = useIsAnswerPending(id);
	const noteButton = useRef<HTMLButtonElement>(null);
	const isGone = data === null;
	const pose = isFront ? FRONT : BEHIND;
	const content = useRef<HTMLDivElement>(null);
	const isScrolling = useOverflows(content);
	const said = (): Said => ({
		note: traderNote(note.fields.notes),
		mistake: joinMistakes(mistakes.chosen),
	});

	useImperativeHandle(ref, () => ({
		take: () => ({
			card: isGone
				? null
				: { id, portfolioId, fingerprint, settle: note.settle },
			said: said(),
		}),
		toggleMistake: (place) => {
			const word = mistakeOrder[place];
			if (word && !isGone) mistakes.toggle(word);
		},
	}));

	const close = () => {
		void note.flush();
		onWritten(said());
		requestAnimationFrame(() =>
			noteButton.current?.focus({ preventScroll: true }),
		);
	};
	return (
		<article
			aria-label={`${trade.symbol} ${TRADE_SIDE_LABEL[trade.side]}`}
			inert={!isFront}
			style={pose.card}
			className={cn(
				"absolute inset-0 origin-bottom rounded-lg border border-edge bg-card will-change-transform group-data-moving/deck:transition-[transform,opacity]",
				MOVING_CLASS,
				isFront ? "z-10 cursor-grab select-none active:cursor-grabbing" : "z-0",
			)}
			{...(isFront ? swipeHandlers : undefined)}
		>
			<div
				ref={content}
				data-card-part={CardPart.Content}
				className={cn(
					"size-full overflow-x-hidden overflow-y-auto overscroll-contain touch-pinch-zoom will-change-[opacity] group-data-moving/deck:transition-opacity",
					isScrolling && "touch-pan-y",
					MOVING_CLASS,
				)}
				style={pose.content}
			>
				<div className="flex min-h-full flex-col gap-3.5 p-4">
					{failure && isFront && (
						<p role="alert" className="text-sm text-warning">
							{failure}
						</p>
					)}
					<CardFacts trade={trade} />
					<CardChart trade={trade} />
					<BrokenRules trade={trade} />
					{isGone ? (
						<p className="text-sm">
							This trade is not in your journal any more. Go on with the next
							one.
						</p>
					) : (
						<>
							<CardMistakes order={mistakeOrder} mistakes={mistakes} />
							<CardNote
								note={note}
								isDisabled={isPending}
								onOpen={onWrite}
								openRef={noteButton}
							/>
						</>
					)}
				</div>
			</div>
			{isFront && <SwipeLabels chosen={mistakes.chosen} />}
			{isFront && isWriting && notePlace && (
				<NoteEditor
					symbol={trade.symbol}
					note={note}
					place={notePlace}
					onClose={close}
				/>
			)}
		</article>
	);
}
