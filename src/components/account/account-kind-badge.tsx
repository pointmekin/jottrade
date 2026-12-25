import { Badge } from "@/components/ui/badge";
import { ACCOUNT_KIND_LABELS, AccountKind } from "@/lib/account";

/** Real money is the usual case, so it has no badge. */
export function AccountKindBadge({ kind }: { kind: AccountKind }) {
	if (kind === AccountKind.Real) return null;
	return <Badge variant="secondary">{ACCOUNT_KIND_LABELS[kind]}</Badge>;
}
