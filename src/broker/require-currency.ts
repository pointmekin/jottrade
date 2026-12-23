import { BrokerError } from "./broker-error";

/** The user can change the reporting currency after the connection was made. */
export function requireCurrency(
	broker: string,
	currency: string,
	reportingCurrency: string,
) {
	if (reportingCurrency !== currency)
		throw new BrokerError(
			`The ${broker} account is in ${currency} and this JotTrade account is in ${reportingCurrency}. Set the reporting currency back to ${currency}.`,
		);
}
