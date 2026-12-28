import { type RefObject, useEffect, useRef } from "react";
import { useLatest } from "./use-latest";

/** What part of the way through the view counts as 0 and as 1. */
export const ScrollPart = {
	/** From the bottom of the window until the middle of the scene is in the middle. */
	Enter: "enter",
	/** While the scene stands still in the window. */
	Pinned: "pinned",
	/** From the bottom of the window until a pinned scene moves on. */
	Whole: "whole",
	/** From the top of the page until the scene is gone. */
	Leave: "leave",
} as const;

export type ScrollPart = (typeof ScrollPart)[keyof typeof ScrollPart];

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function progressOf(
	part: ScrollPart,
	/** `stage` is the height of the part that stands still. */
	{ top, height, stage }: { top: number; height: number; stage: number },
	view: number,
) {
	const isLong = height > stage * 1.5;
	if (part === ScrollPart.Leave) return clamp(-top / height);
	if (part === ScrollPart.Whole && isLong) return clamp((view - top) / height);
	// A pinned scene on a low window is as high as its content, and does not stand still.
	if (part === ScrollPart.Pinned && isLong)
		return clamp((Math.min(0, view - stage) - top) / (height - stage));
	return clamp((view - top) / (view / 2 + Math.min(height, view) / 2));
}

const stageOf = (part: ScrollPart, scene: HTMLElement) =>
	part === ScrollPart.Pinned || part === ScrollPart.Whole
		? (scene.firstElementChild as HTMLElement).offsetHeight
		: undefined;

/**
 * Writes the progress of a scene in its `--p`, from 0 to 1, without a React render. The style sheet
 * starts with the finished scene, so a visitor without scripts or with reduced motion sees that.
 */
export function useScrollProgress<Element extends HTMLElement>(
	part: ScrollPart,
	onProgress?: (progress: number) => void,
): RefObject<Element | null> {
	const ref = useRef<Element>(null);
	const report = useLatest(onProgress);
	useEffect(() => {
		const scene = ref.current;
		if (!scene || !window.matchMedia) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		let frame = 0;
		let last = -1;
		const measure = () => {
			frame = 0;
			const { top, height } = scene.getBoundingClientRect();
			const view = window.innerHeight;
			const stage = stageOf(part, scene);
			// A stage that is higher than the window shows its end before it stands still.
			if (stage) scene.style.setProperty("--over", `${stage - view}px`);
			const next = progressOf(
				part,
				{ top, height, stage: stage ?? view },
				view,
			);
			if (next === last) return;
			last = next;
			scene.style.setProperty("--p", next.toFixed(4));
			report.current?.(next);
		};
		const ask = () => {
			frame ||= requestAnimationFrame(measure);
		};
		measure();
		window.addEventListener("scroll", ask, { passive: true });
		window.addEventListener("resize", ask);
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("scroll", ask);
			window.removeEventListener("resize", ask);
		};
	}, [part, report]);
	return ref;
}
