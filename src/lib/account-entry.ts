export const AccountEntryKind = {
	Deposit: "DEPOSIT",
	Withdrawal: "WITHDRAWAL",
	Adjustment: "ADJUSTMENT",
} as const;

export type AccountEntryKind =
	(typeof AccountEntryKind)[keyof typeof AccountEntryKind];

export const ACCOUNT_ENTRY_LABEL: Record<AccountEntryKind, string> = {
	[AccountEntryKind.Deposit]: "Deposit",
	[AccountEntryKind.Withdrawal]: "Withdrawal",
	[AccountEntryKind.Adjustment]: "Adjustment",
};

export type AccountEntryRecord = {
	id: number;
	occurredAt: string;
	amount: number;
	kind: AccountEntryKind;
	note: string | null;
};

export const AccountEntriesView = {
	Funding: "funding",
	Adjustments: "adjustments",
} as const;

export type AccountEntriesView =
	(typeof AccountEntriesView)[keyof typeof AccountEntriesView];
