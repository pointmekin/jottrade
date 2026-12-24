import { createFileRoute, redirect } from "@tanstack/react-router";
import { AccountEntriesView } from "@/lib/account-entry";

const ENTRIES_VIEWS: unknown[] = Object.values(AccountEntriesView);

/** The old address. Bookmarks, review notes and installed apps still open it. */
export const Route = createFileRoute("/_authenticated/journal")({
	beforeLoad: ({ location }) => {
		const { view } = location.search as { view?: AccountEntriesView };
		// Deposits, withdrawals and adjustments moved next to their account.
		if (view && ENTRIES_VIEWS.includes(view))
			throw redirect({
				to: "/settings/accounts",
				search: { entries: view },
				replace: true,
			});
		throw redirect({
			to: "/trades",
			search: location.search,
			hash: location.hash,
			replace: true,
		});
	},
});
