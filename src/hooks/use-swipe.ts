import { type PointerEvent, type RefObject, useRef } from "react";
import {
	Direction,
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

/**
 * Moves the front card of a deck with a finger or the mouse. The place of the
 * card goes to CSS variables and data attributes on the deck, so a move does
 * not render React: `--swipe-x`, `--swipe-turn`, `--swipe-rise` from 0 to 1,
 * `data-side` and `data-armed` ("left" or "right"), `data-moving`, and
 * `data-gone` while the card is outside.
 */
export function useSwipe(
	deck: RefObject<HTMLElement | null>,
	/** Its width decides how far a swipe must go. */
	stage: RefObject<HTMLElement | null>,
	{
		isLocked,
		onSwipe,
	}: { isLocked: () => boolean; onSwipe: (direction: Direction) => void },
) {
	const drag = useRef<Drag | null>(null);
	const wasDragged = useRef(false);
	const widthOf = () => stage.current?.clientWidth || window.innerWidth;

	const place = (dx: number) => {
		const element = deck.current;
		if (!element) return;
		const { progress, isFar, turn } = swipeView(dx, widthOf());
		const side = dx > 0 ? "right" : "left";
		const wasFar = element.dataset.armed !== undefined;
		element.style.setProperty("--swipe-x", `${dx}px`);
		element.style.setProperty("--swipe-turn", `${turn}deg`);
		element.style.setProperty("--swipe-rise", String(progress));
		if (dx) element.dataset.side = side;
		else delete element.dataset.side;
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
	const setGone = (isGone: boolean) => {
		if (!deck.current) return;
		if (isGone) deck.current.dataset.gone = "";
		else delete deck.current.dataset.gone;
	};
	const rest = () => {
		setGone(false);
		setMoving(false);
		place(0);
	};
	const outside = (direction: Direction) => direction * (widthOf() + 80);

	/** Sends the front card away, then calls `onGone`. */
	const leave = (direction: Direction, onGone: () => void) => {
		if (isReduced()) return onGone();
		setMoving(true);
		setGone(true);
		place(outside(direction));
		setTimeout(onGone, SWIPE_LEAVE_MS);
	};
	/** Brings the front card in from the side where it left. */
	const enter = (direction: Direction) => {
		if (isReduced()) return rest();
		setMoving(false);
		setGone(true);
		place(outside(direction));
		// The browser must see the card outside before it can move in.
		deck.current?.getBoundingClientRect();
		setMoving(true);
		setGone(false);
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
		if (!now.isSideways) {
			const x = event.clientX - now.startX;
			const y = event.clientY - now.startY;
			if (Math.max(Math.abs(x), Math.abs(y)) < SWIPE_START) return;
			if (Math.abs(y) >= Math.abs(x)) {
				drag.current = null;
				return;
			}
			now.isSideways = true;
			now.startX += Math.sign(x) * SWIPE_START;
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
