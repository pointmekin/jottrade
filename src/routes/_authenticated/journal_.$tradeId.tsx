import { createFileRoute, redirect } from "@tanstack/react-router";

/** The old address. Bookmarks, review notes and installed apps still open it. */
export const Route = createFileRoute("/_authenticated/journal_/$tradeId")({
	beforeLoad: ({ location, params }) => {
		throw redirect({
			to: "/trades/$tradeId",
			params,
			search: location.search,
			hash: location.hash,
			replace: true,
		});
	},
});
