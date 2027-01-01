import { Badge } from "@/components/ui/badge";
import { type AccountKind, accountNote } from "@/lib/account";

/** Real money is the usual case, so it has no badge. */
export function AccountKindBadge(account: {
	kind: AccountKind;
	isSample?: boolean;
}) {
	const note = accountNote(account);
	return note && <Badge variant="secondary">{note}</Badge>;
}
