import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old address. Bookmarks, review notes and installed apps still open it. */
export const Route = createFileRoute("/_authenticated/journal")({
	beforeLoad: ({ location }) => {
		throw redirect({
			to: "/trades",
			search: location.search,
			hash: location.hash,
			replace: true,
		});
	},
});
