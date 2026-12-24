import { useEffect, useState } from "react";

const TICK_MS = 15_000;

/** The time now, for a text such as "3 minutes old". */
export function useNow() {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), TICK_MS);
		return () => clearInterval(timer);
	}, []);
	return now;
}
