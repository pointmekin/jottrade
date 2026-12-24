import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old address. Bookmarks, review notes and installed apps still open it. */
export const Route = createFileRoute("/_authenticated/strategies")({
	beforeLoad: ({ location }) => {
		throw redirect({
			to: "/insights/strategies",
			search: location.search,
			hash: location.hash,
			replace: true,
		});
	},
});
