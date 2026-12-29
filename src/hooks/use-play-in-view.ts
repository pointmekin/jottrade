import { type RefObject, useEffect, useRef } from "react";

/** The top of a scene is this far up the window when the scene starts. */
const START = 0.7;

/**
 * Plays a scene one time, on its own clock, when it comes into view. The scroll only starts it.
 * `src/landing.css` holds the motion. A scene that is in view before the scripts start stays
 * finished, so nothing that the visitor already reads disappears.
 */
export function usePlayInView<
	Element extends HTMLElement,
>(): RefObject<Element | null> {
	const ref = useRef<Element>(null);
	useEffect(() => {
		const scene = ref.current;
		if (!scene || !window.matchMedia || !window.IntersectionObserver) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		if (scene.getBoundingClientRect().top < window.innerHeight * START) return;
		scene.dataset.play = "wait";
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
				scene.dataset.play = "run";
				observer.disconnect();
			},
			{ rootMargin: `0px 0px -${Math.round((1 - START) * 100)}% 0px` },
		);
		observer.observe(scene);
		return () => {
			observer.disconnect();
			delete scene.dataset.play;
		};
	}, []);
	return ref;
}
