import {
	BrokerConnectionStatus,
	type BrokerConnectionView,
	needsDecision,
	reviewRows,
} from "./broker-connection";
import { DEFAULT_CURRENCY, type Money } from "./currency";

/** A few words on what a connection needs from the trader. Null when it needs nothing. */
export function connectionWarning(
	connection: Pick<
		BrokerConnectionView,
		"status" | "lastError" | "reviews" | "isArchived"
	>,
): string | null {
	if (connection.isArchived) return null;
	if (connection.status === BrokerConnectionStatus.KeyRejected)
		return "Broker key rejected";
	if (connection.lastError) return "Last sync failed";
	const rows = reviewRows(connection);
	return rows > 0 ? needsDecision(rows) : null;
}

/** Many currencies share the $ sign, so the code shows as soon as one account is not in US dollars. */
export function formatBalance(
	account: { balance: number; currency: string },
	accounts: { currency: string }[],
	{ formatMoney, formatMoneyWithCode }: Money,
) {
	const format = accounts.every((item) => item.currency === DEFAULT_CURRENCY)
		? formatMoney
		: formatMoneyWithCode;
	return format(account.balance, account.currency);
}
