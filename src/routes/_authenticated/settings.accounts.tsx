import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { TradingAccounts } from "@/components/settings/TradingAccounts";
import { AccountEntriesView } from "@/lib/account-entry";
import { pageTitle } from "@/lib/page-title";
import { PROP_ENTRIES_VIEW } from "@/lib/prop-entry";

const accountsSearchSchema = z.object({
	/** The account whose entries are open. Without it, `entries` opens the active account. */
	account: z.number().int().positive().optional().catch(undefined),
	entries: z
		.enum({ ...AccountEntriesView, PropEntries: PROP_ENTRIES_VIEW })
		.optional()
		.catch(undefined),
});

export const Route = createFileRoute("/_authenticated/settings/accounts")({
	validateSearch: accountsSearchSchema,
	head: pageTitle("Accounts"),
	component: AccountsPage,
});

function AccountsPage() {
	const { account, entries } = Route.useSearch();
	const navigate = Route.useNavigate();
	return (
		<TradingAccounts
			openEntries={entries && { accountId: account, view: entries }}
			onOpenEntriesChange={(next) =>
				navigate({
					search: { account: next?.accountId, entries: next?.view },
					replace: true,
					resetScroll: false,
				})
			}
		/>
	);
}
