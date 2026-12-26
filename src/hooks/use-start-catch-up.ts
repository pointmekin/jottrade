import { useLocation } from "@tanstack/react-router";
import { useAccounts } from "@/hooks/use-accounts";
import { authClient } from "@/lib/auth-client";
import { CATCH_UP } from "@/lib/catch-up";
import { catchUpKey, useCatchUpStore } from "@/lib/catch-up-store";

/** A new round, and the page that the cross goes back to. */
export function useStartCatchUp() {
	const { activeAccount, group } = useAccounts();
	const { data: session } = authClient.useSession();
	const { pathname, search } = useLocation();
	return () => {
		const { setStartedFrom, start } = useCatchUpStore.getState();
		// A trade that a card opened leads back to Catch up, so the cross must not lead to it.
		if (!("from" in search && search.from === CATCH_UP))
			setStartedFrom({ to: pathname, search });
		if (!session) return;
		// With all accounts, the page asks which one, so each of them starts again.
		const accounts = group?.accounts ?? (activeAccount ? [activeAccount] : []);
		for (const { id } of accounts) start(catchUpKey(session.user.id, id));
	};
}
