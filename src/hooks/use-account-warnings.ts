import { useBrokerConnections } from "@/hooks/use-broker";
import { connectionWarning } from "@/lib/account-menu";

/** What each account needs from the trader, by account id. */
export function useAccountWarnings() {
	const { data: connections = [] } = useBrokerConnections();
	const warnings = new Map<number, string>();
	for (const connection of connections) {
		const warning = connectionWarning(connection);
		if (warning) warnings.set(connection.portfolioId, warning);
	}
	return warnings;
}
