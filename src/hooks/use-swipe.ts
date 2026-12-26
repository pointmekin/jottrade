import { type PointerEvent, type RefObject, useRef } from "react";
import {
	behindOpacity,
	behindPose,
	Direction,
	frontPose,
	SWIPE_EDGE,
	SWIPE_LEAVE_MS,
	SWIPE_START,
	swipeCounts,
	swipeView,
} from "@/lib/catch-up";

type Drag = {
	pointerId: number;
	startX: number;
	startY: number;
	lastX: number;
	lastAt: number;
	speed: number;
	isSideways: boolean;
	dx: number;
};

/** A finger that rests this long before it lifts does not flick. */
const REST_MS = 90;
const VIBRATION_MS = 8;

const isReduced = () =>
	window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isNearEdge = ({ pointerType, clientX }: PointerEvent) =>
	pointerType === "touch" &&
	(clientX < SWIPE_EDGE || clientX > window.innerWidth - SWIPE_EDGE);

/** The parts of a card that a swipe moves. */
export const CardPart = { Content: "content", Labels: "labels" } as const;

const setStyle = (
	card: Element | null | undefined,
	style: Partial<CSSStyleDeclaration>,
	part?: (typeof CardPart)[keyof typeof CardPart],
) => {
	const element = part
		? card?.querySelector<HTMLElement>(`[data-card-part=${part}]`)
		: (card as HTMLElement | null);
	if (element) Object.assign(element.style, style);
};

function placeCards(
	stage: HTMLElement | null,
	{
		dx,
		turn,
		rise,
		isGone,
	}: { dx: number; turn: number; rise: number; isGone: boolean },
) {
	const front = stage?.querySelector("article:not([inert])");
	const behind = stage?.querySelector("article[inert]");
	setStyle(front, { ...frontPose(dx, turn), opacity: isGone ? "0" : "1" });
	setStyle(
		front,
		{ opacity: String(Math.min(1, rise * 1.6)) },
		CardPart.Labels,
	);
	// A failed save can put a card behind while it leaves.
	setStyle(behind, { ...behindPose(rise), opacity: "1" });
	setStyle(behind, { opacity: String(behindOpacity(rise)) }, CardPart.Content);
}

/**
 * Moves the front card of a deck with a finger or the mouse, without a React
 * render. Each card has its own place in its own style. A place on the deck
 * would also move the next card when it comes to the front. The deck has only
 * `data-side` and `data-armed` ("left" or "right"), and `data-moving`.
 */
export function useSwipe(
	deck: RefObject<HTMLElement | null>,
	/** It holds the cards, and its width decides how far a swipe must go. */
	stage: RefObject<HTMLElement | null>,
	{
		isLocked,
		onSwipe,
	}: { isLocked: () => boolean; onSwipe: (direction: Direction) => void },
) {
	const drag = useRef<Drag | null>(null);
	const wasDragged = useRef(false);
	const widthOf = () => stage.current?.clientWidth || window.innerWidth;

	const place = (dx: number, isGone = false) => {
		const element = deck.current;
		if (!element) return;
		const { progress, isFar, turn } = swipeView(dx, widthOf());
		const side = dx > 0 ? "right" : "left";
		const wasFar = element.dataset.armed !== undefined;
		placeCards(stage.current, { dx, turn, rise: progress, isGone });
		// It stays when the card goes back, so the label can fade.
		if (dx) element.dataset.side = side;
		if (isFar) element.dataset.armed = side;
		else delete element.dataset.armed;
		if (isFar && !wasFar && drag.current && "vibrate" in navigator)
			navigator.vibrate(VIBRATION_MS);
	};
	const setMoving = (isMoving: boolean) => {
		if (!deck.current) return;
		if (isMoving) deck.current.dataset.moving = "";
		else delete deck.current.dataset.moving;
	};
	const rest = () => {
		setMoving(false);
		place(0);
	};
	const outside = (direction: Direction) => direction * (widthOf() + 80);

	/** Sends the front card away, then calls `onGone`. */
	const leave = (direction: Direction, onGone: () => void) => {
		if (isReduced()) return onGone();
		setMoving(true);
		place(outside(direction), true);
		setTimeout(onGone, SWIPE_LEAVE_MS);
	};
	/** Brings the front card in from the side where it left. */
	const enter = (direction: Direction) => {
		if (isReduced()) return rest();
		setMoving(false);
		place(outside(direction), true);
		// The browser must see the card outside before it can move in.
		deck.current?.getBoundingClientRect();
		setMoving(true);
		place(0);
	};

	const onPointerDown = (event: PointerEvent<HTMLElement>) => {
		wasDragged.current = false;
		if (isLocked() || event.button || drag.current || isNearEdge(event)) return;
		setMoving(false);
		drag.current = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			lastX: event.clientX,
			lastAt: event.timeStamp,
			speed: 0,
			isSideways: false,
			dx: 0,
		};
	};
	const onPointerMove = (event: PointerEvent<HTMLElement>) => {
		const now = drag.current;
		if (now?.pointerId !== event.pointerId) return;
		// The mouse button went up outside the card, so its pointerup did not come here.
		if (event.pointerType === "mouse" && !event.buttons) {
			drag.current = null;
			return;
		}
		if (!now.isSideways) {
			const x = event.clientX - now.startX;
			const y = event.clientY - now.startY;
			// A thumb often starts a swipe up or down. When the card scrolls, the browser cancels the pointer.
			if (Math.abs(x) < SWIPE_START || Math.abs(y) >= Math.abs(x)) {
				now.lastX = event.clientX;
				now.lastAt = event.timeStamp;
				return;
			}
			now.isSideways = true;
			// From the last place of the finger, so the card does not jump to it.
			now.startX = now.lastX;
			wasDragged.current = true;
			event.currentTarget.setPointerCapture(event.pointerId);
		}
		const time = event.timeStamp - now.lastAt;
		if (time > 0) {
			now.speed = (0.7 * (event.clientX - now.lastX)) / time + 0.3 * now.speed;
			now.lastAt = event.timeStamp;
			now.lastX = event.clientX;
		}
		now.dx = event.clientX - now.startX;
		place(now.dx);
	};
	const onPointerEnd = (event: PointerEvent<HTMLElement>) => {
		const last = drag.current;
		if (last?.pointerId !== event.pointerId) return;
		drag.current = null;
		if (!last.isSideways) return;
		// The click of this drag comes first. A later one is a real press.
		setTimeout(() => {
			wasDragged.current = false;
		}, 0);
		const speed = event.timeStamp - last.lastAt > REST_MS ? 0 : last.speed;
		if (
			event.type === "pointerup" &&
			!isLocked() &&
			swipeCounts(last.dx, widthOf(), speed)
		)
			return onSwipe(last.dx > 0 ? Direction.Right : Direction.Left);
		setMoving(true);
		place(0);
	};

	return {
		rest,
		leave,
		enter,
		handlers: {
			onPointerDown,
			onPointerMove,
			onPointerUp: onPointerEnd,
			onPointerCancel: onPointerEnd,
			/** A drag that ends on a button does not press it. */
			onClickCapture: (event: {
				stopPropagation(): void;
				preventDefault(): void;
			}) => {
				if (!wasDragged.current) return;
				event.stopPropagation();
				event.preventDefault();
			},
		},
	};
}
