import { useCallback, useEffect, useState } from "react";

export const AuthStatus = {
	Idle: "idle",
	Email: "email",
	Google: "google",
} as const;
export type AuthStatus = (typeof AuthStatus)[keyof typeof AuthStatus];

// A check that never answers must not lock a signed-out visitor out.
export const SESSION_CHECK_LIMIT_MS = 10_000;

/** False in the server HTML. True from the end of the first session check. */
function useSessionChecked(isPending: boolean) {
	const [isChecked, setIsChecked] = useState(false);
	useEffect(() => {
		if (!isPending) {
			setIsChecked(true);
			return;
		}
		const timer = setTimeout(() => setIsChecked(true), SESSION_CHECK_LIMIT_MS);
		return () => clearTimeout(timer);
	}, [isPending]);
	return isChecked;
}

// One request at a time on an auth page: the email form and the Google button
// share this state, so a tap on one locks the other until it fails.
// Both wait for the session check: a signed-in visitor who submits before it
// ends would replace their session.
export function useAuthStatus({
	isSessionPending,
}: {
	isSessionPending: boolean;
}) {
	const isReady = useSessionChecked(isSessionPending);
	const [status, setStatus] = useState<AuthStatus>(AuthStatus.Idle);
	const [error, setError] = useState("");

	// Back from Google can restore this page from the browser cache with the
	// pending state still set, which would leave the button stuck.
	useEffect(() => {
		const reset = (event: PageTransitionEvent) => {
			if (event.persisted) setStatus(AuthStatus.Idle);
		};
		window.addEventListener("pageshow", reset);
		return () => window.removeEventListener("pageshow", reset);
	}, []);

	const start = useCallback((next: Exclude<AuthStatus, "idle">) => {
		setStatus(next);
		setError("");
	}, []);

	const fail = useCallback((message: string) => {
		setStatus(AuthStatus.Idle);
		setError(message);
	}, []);

	return {
		status,
		error,
		isReady,
		busy: status !== AuthStatus.Idle,
		start,
		fail,
	};
}

export type AuthFlow = ReturnType<typeof useAuthStatus>;
