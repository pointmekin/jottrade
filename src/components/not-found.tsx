import { Link } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { SIGNED_IN_HOME } from "@/lib/return-path";

// The root route holds this page, so a direct import would load the shell on the public pages too.
const AppShell = lazy(() =>
	import("@/components/app-shell").then((module) => ({
		default: module.AppShell,
	})),
);

/** An address that the app does not have. */
export function NotFound() {
	return (
		<Suspense fallback={<Message />}>
			<AppShell>
				<Message />
			</AppShell>
		</Suspense>
	);
}

function Message() {
	return (
		<main className="px-4 py-16 md:px-7">
			<h1 className="text-2xl font-medium">This page is not here</h1>
			<p className="mt-1.5 text-base text-muted-foreground">
				The address is wrong, or the page moved.
			</p>
			<Link
				to={SIGNED_IN_HOME}
				className="mt-4 inline-flex min-h-6 items-center underline underline-offset-4 pointer-coarse:min-h-11"
			>
				Go to Home
			</Link>
		</main>
	);
}
