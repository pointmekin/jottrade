import { Link } from "@tanstack/react-router";
import { SIGNED_IN_HOME } from "@/lib/return-path";

/** An address that the app does not have. */
export function NotFound() {
	return (
		<main className="px-4 py-16 md:px-7">
			<h1 className="text-2xl font-medium">This page is not here</h1>
			<p className="mt-1.5 text-base text-muted-foreground">
				The address is wrong, or the page moved.
			</p>
			<Link
				to={SIGNED_IN_HOME}
				className="mt-4 inline-flex min-h-6 items-center underline underline-offset-4 pointer-coarse:min-h-9"
			>
				Go to Home
			</Link>
		</main>
	);
}
