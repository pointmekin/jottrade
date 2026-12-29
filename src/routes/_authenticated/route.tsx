import {
	createFileRoute,
	Navigate,
	Outlet,
	useHydrated,
	useLocation,
} from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Spinner } from "@/components/ui/spinner";
import { useBrokerAutoSync } from "@/hooks/use-broker";
import { serverSetupQuery } from "@/hooks/use-server-setup";
import { authClient } from "@/lib/auth-client";
import { returnPathOf } from "@/lib/return-path";

export const Route = createFileRoute("/_authenticated")({
	loader: ({ context }) => context.queryClient.prefetchQuery(serverSetupQuery),
	component: RouteComponent,
});

function BrokerAutoSync() {
	useBrokerAutoSync();
	return null;
}

function ToSignIn({ from }: { from: string }) {
	// The address changes to /sign-in while this is still on the page, so the first one counts.
	const [next] = useState(() => returnPathOf(from));
	return <Navigate to="/sign-in" search={{ next }} />;
}

function RouteComponent() {
	return (
		<AppShell>
			<SignedInPage />
		</AppShell>
	);
}

function SignedInPage() {
	const { data: session, isPending } = authClient.useSession();
	// The server has no session, so the first client render must match it.
	const isHydrated = useHydrated();
	const { href } = useLocation();
	if (!isHydrated || isPending) {
		return (
			<div className="flex items-center justify-center h-screen w-full">
				<Spinner className="size-10" />
			</div>
		);
	}

	if (!session) {
		return <ToSignIn from={href} />;
	}

	return (
		<>
			<BrokerAutoSync />
			<Outlet />
		</>
	);
}
