import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old address. Bookmarks and installed apps still open it. */
export const Route = createFileRoute("/_authenticated/profile")({
	beforeLoad: ({ location }) => {
		throw redirect({
			to: "/settings/security",
			search: location.search,
			hash: location.hash,
			replace: true,
		});
	},
});
