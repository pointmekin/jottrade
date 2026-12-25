import {
	createFileRoute,
	Navigate,
	Outlet,
	useHydrated,
	useLocation,
} from "@tanstack/react-router";
import { useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { useBrokerAutoSync } from "@/hooks/use-broker";
import { authClient } from "@/lib/auth-client";
import { returnPath } from "@/lib/return-path";

export const Route = createFileRoute("/_authenticated")({
	component: RouteComponent,
});

function BrokerAutoSync() {
	useBrokerAutoSync();
	return null;
}

function ToSignIn({ from }: { from?: string }) {
	// The address changes to /sign-in while this is still on the page, so the first one counts.
	const [next] = useState(() => returnPath(from));
	return <Navigate to="/sign-in" search={{ next }} />;
}

function RouteComponent() {
	const { data: session, isPending } = authClient.useSession();
	// The server has no session, so the first client render must match it.
	const isHydrated = useHydrated();
	const { href } = useLocation();
	// After a sign-out here, the next person to sign in starts on Home, not on the page of the last one.
	const [hadSession, setHadSession] = useState(false);
	if (session && !hadSession) setHadSession(true);

	if (!isHydrated || isPending) {
		return (
			<div className="flex items-center justify-center h-screen w-full">
				<Spinner className="size-10" />
			</div>
		);
	}

	if (!session) {
		return <ToSignIn from={hadSession ? undefined : href} />;
	}

	return (
		<>
			<BrokerAutoSync />
			<Outlet />
		</>
	);
}
