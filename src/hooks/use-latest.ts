import { useLayoutEffect, useRef } from "react";

/** The newest value for an effect that must not run again when the value changes. */
export function useLatest<Value>(value: Value) {
	const latest = useRef(value);
	useLayoutEffect(() => {
		latest.current = value;
	});
	return latest;
}
