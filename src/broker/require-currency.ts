import { BrokerError } from "./broker-error";

/** An older account can have another currency than its broker. A new one cannot. */
export function requireCurrency(
	broker: string,
	currency: string,
	reportingCurrency: string,
) {
	if (reportingCurrency !== currency)
		throw new BrokerError(
			`The ${broker} account is in ${currency} and this JotTrade account is in ${reportingCurrency}. Open Settings, Accounts, edit this account and set its currency back to ${currency}.`,
		);
}
