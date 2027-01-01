export const AccountKind = {
	Real: "REAL",
	Demo: "DEMO",
} as const;

export type AccountKind = (typeof AccountKind)[keyof typeof AccountKind];

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
	[AccountKind.Real]: "Real",
	[AccountKind.Demo]: "Demo",
};

export const ACCOUNT_ARCHIVED =
	"This account is archived, so it takes nothing new. Use it again in Settings, Accounts, or choose another account.";

/** `accountInUse` in `src/db/portfolios.ts` is the same condition for a query. */
export const isInUse = ({ archivedAt }: { archivedAt: string | null }) =>
	archivedAt === null;

/** What the name of an account does not say. Real money is the usual case, so it says nothing. */
export function accountNote({
	kind,
	isSample,
	archivedAt,
}: {
	kind: AccountKind;
	isSample?: boolean;
	archivedAt?: string | null;
}) {
	if (archivedAt) return "Archived";
	if (isSample) return "Sample trades";
	return kind === AccountKind.Demo ? ACCOUNT_KIND_LABELS[kind] : undefined;
}
