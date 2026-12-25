import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { SIGNED_IN_HOME } from "@/lib/return-path";

/** A page that stopped with an error. The router writes the details to the console. */
export function PageFailed() {
	return (
		<main className="px-4 py-16 md:px-7">
			<h1 className="text-2xl font-medium">This page did not open</h1>
			<p className="mt-1.5 text-base text-muted-foreground">
				Your saved trades are safe. Reload the page, or go to Home.
			</p>
			<div className="mt-4 flex gap-2">
				<Button onClick={() => window.location.reload()}>Reload page</Button>
				<Button asChild variant="ghost">
					<Link to={SIGNED_IN_HOME}>Go to Home</Link>
				</Button>
			</div>
		</main>
	);
}
