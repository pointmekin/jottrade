import { type RefObject, useEffect, useState } from "react";

/** True from the moment that the element is on the screen, or almost. */
export function useWasSeen(ref: RefObject<HTMLElement | null>) {
	const [wasSeen, setWasSeen] = useState(false);
	useEffect(() => {
		if (!ref.current || wasSeen) return;
		if (!("IntersectionObserver" in window)) {
			setWasSeen(true);
			return;
		}
		const observer = new IntersectionObserver(
			([entry]) => entry.isIntersecting && setWasSeen(true),
			{ rootMargin: "120px" },
		);
		observer.observe(ref.current);
		return () => observer.disconnect();
	}, [ref, wasSeen]);
	return wasSeen;
}
