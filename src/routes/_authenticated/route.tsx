import {
	createFileRoute,
	Navigate,
	Outlet,
	useHydrated,
} from "@tanstack/react-router";
import { Spinner } from "@/components/ui/spinner";
import { useBrokerAutoSync } from "@/hooks/use-broker";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/_authenticated")({
	component: RouteComponent,
});

function BrokerAutoSync() {
	useBrokerAutoSync();
	return null;
}

function RouteComponent() {
	const { data: session, isPending } = authClient.useSession();
	// The server has no session, so the first client render must match it.
	const isHydrated = useHydrated();

	if (!isHydrated || isPending) {
		return (
			<div className="flex items-center justify-center h-screen w-full">
				<Spinner className="size-10" />
			</div>
		);
	}

	if (!session) {
		return <Navigate to="/sign-in" />;
	}

	return (
		<>
			<BrokerAutoSync />
			<Outlet />
		</>
	);
}
