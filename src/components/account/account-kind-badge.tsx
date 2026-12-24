import { Badge } from "@/components/ui/badge";
import { ACCOUNT_KIND_LABELS, type AccountKind } from "@/lib/account";

export function AccountKindBadge({ kind }: { kind: AccountKind }) {
	return <Badge variant="secondary">{ACCOUNT_KIND_LABELS[kind]}</Badge>;
}
