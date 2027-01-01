import { AccountKind } from "./account";
import type { AccountGroupScope } from "./account-scope";
import { type DayClock, screenClock, tradingDay } from "./trading-day";

type GroupAccount = {
	id: number;
	name: string;
	kind: AccountKind;
	currency: string;
	isSample: boolean;
	balance: number;
	tradeCount: number;
	reviewTimezone: string | null;
	dayEndsAt: number;
	weekStartsOn: number;
};

export const LeftOutReason = {
	/** JotTrade does not convert money, so it never adds two currencies. */
	Currency: "currency",
	Demo: "demo",
	/** Invented trades, so no choice of the trader can add them. */
	Sample: "sample",
} as const;
export type LeftOutReason = (typeof LeftOutReason)[keyof typeof LeftOutReason];

export type LeftOutAccount<T = GroupAccount> = {
	account: T;
	reason: LeftOutReason;
};

/** "All accounts": the accounts that count, and those that do not with the reason. */
export type AccountGroup<T = GroupAccount> = {
	label: string;
	currency: string;
	withDemo: boolean;
	accounts: T[];
	leftOut: LeftOutAccount<T>[];
	scope: AccountGroupScope;
};

const MIN_ACCOUNTS = 2;

/** The currencies with two accounts or more. Fewer accounts have nothing to add. */
export function groupCurrencies(
	accounts: Pick<GroupAccount, "currency" | "isSample">[],
) {
	const counts = new Map<string, number>();
	for (const { currency, isSample } of accounts)
		if (!isSample) counts.set(currency, (counts.get(currency) ?? 0) + 1);
	return [...counts].flatMap(([currency, count]) =>
		count >= MIN_ACCOUNTS ? [currency] : [],
	);
}

function leftOutReason(
	{ currency, kind, isSample }: GroupAccount,
	group: { currency: string; withDemo: boolean },
) {
	if (isSample) return LeftOutReason.Sample;
	if (currency !== group.currency) return LeftOutReason.Currency;
	if (kind === AccountKind.Demo && !group.withDemo) return LeftOutReason.Demo;
	return null;
}

export function accountGroup<T extends GroupAccount>(
	accounts: T[],
	currency: string,
	withDemo: boolean,
): AccountGroup<T> {
	const counted: T[] = [];
	const leftOut: LeftOutAccount<T>[] = [];
	for (const account of accounts) {
		const reason = leftOutReason(account, { currency, withDemo });
		if (reason) leftOut.push({ account, reason });
		else counted.push(account);
	}
	const isOneCurrency = accounts.every(
		(item) => item.isSample || item.currency === currency,
	);
	return {
		// With another currency in the list, "All accounts" would promise too much.
		label: isOneCurrency ? "All accounts" : `All ${currency} accounts`,
		currency,
		withDemo,
		accounts: counted,
		leftOut,
		scope: { currency, ids: counted.map(({ id }) => id) },
	};
}

/** The chosen group, or the first one when its accounts were deleted or changed their currency. */
export function chosenGroup<T extends GroupAccount>(
	accounts: T[],
	currency: string | undefined,
	withDemo: boolean,
) {
	if (!currency) return undefined;
	const currencies = groupCurrencies(accounts);
	const shown = currencies.includes(currency) ? currency : currencies[0];
	return shown ? accountGroup(accounts, shown, withDemo) : undefined;
}

export const groupBalance = ({ accounts }: Pick<AccountGroup, "accounts">) =>
	accounts.reduce((sum, { balance }) => sum + balance, 0);

/**
 * The trading day that the pages of a group open on: the latest "today" of its
 * accounts. An earlier one would hide the newest trades of another account.
 */
export function groupClock(
	accounts: Pick<GroupAccount, "reviewTimezone" | "dayEndsAt">[],
	now = new Date(),
): DayClock {
	let [clock, ...others] = accounts.map((account) => screenClock(account));
	if (!clock) return screenClock(undefined);
	for (const other of others)
		if (tradingDay(now, other) > tradingDay(now, clock)) clock = other;
	return clock;
}

/** Accounts with other hours or time zones, so one moment can be on two days. */
export const hasSeveralClocks = (
	accounts: Pick<GroupAccount, "reviewTimezone" | "dayEndsAt">[],
) =>
	new Set(
		accounts.map((account) => {
			const { timeZone, dayEndsAt } = screenClock(account);
			return `${timeZone} ${dayEndsAt}`;
		}),
	).size > 1;

const MONDAY = 1;

/** The first day of the week when every account has the same one, else Monday. */
export function groupWeekStart(accounts: Pick<GroupAccount, "weekStartsOn">[]) {
	const [first] = accounts;
	return first &&
		accounts.every(({ weekStartsOn }) => weekStartsOn === first.weekStartsOn)
		? first.weekStartsOn
		: MONDAY;
}

const nameOf = ({ name, kind }: Pick<GroupAccount, "name" | "kind">) =>
	kind === AccountKind.Demo ? `${name} (demo)` : name;

/** "Main, Prop, Practice (demo) and 9 more". */
export function countedText(
	accounts: Pick<GroupAccount, "name" | "kind">[],
	limit = accounts.length,
) {
	const shown = accounts.slice(0, limit).map(nameOf);
	const more = accounts.length - shown.length;
	return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ");
}

function leftOutName({ account, reason }: LeftOutAccount) {
	if (reason === LeftOutReason.Sample) return `${account.name} (sample trades)`;
	if (reason === LeftOutReason.Currency)
		return `${account.name} (${account.currency})`;
	return nameOf(account);
}

/** "Euro (EUR), Practice (demo), Sample (sample trades)". */
export const leftOutText = (leftOut: LeftOutAccount[]) =>
	leftOut.map(leftOutName).join(", ");
