import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old address. Bookmarks, review notes and installed apps still open it. */
export const Route = createFileRoute("/_authenticated/dashboard")({
	beforeLoad: ({ location }) => {
		throw redirect({
			to: "/home",
			search: location.search,
			hash: location.hash,
			replace: true,
		});
	},
});
