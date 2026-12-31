export const AccountKind = {
	Real: "REAL",
	Demo: "DEMO",
} as const;

export type AccountKind = (typeof AccountKind)[keyof typeof AccountKind];

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
	[AccountKind.Real]: "Real",
	[AccountKind.Demo]: "Demo",
};

/** What the name of an account does not say. Real money is the usual case, so it says nothing. */
export function accountNote({
	kind,
	isSample,
}: {
	kind: AccountKind;
	isSample?: boolean;
}) {
	if (isSample) return "Sample trades";
	return kind === AccountKind.Demo ? ACCOUNT_KIND_LABELS[kind] : undefined;
}
