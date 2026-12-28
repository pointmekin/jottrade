import { useId } from "react";
import { Label } from "@/components/ui/label";
import { useCurrencyUse } from "@/hooks/use-currency-use";
import {
	type CurrencyUse,
	fixedCurrencyText,
	isCurrencyFixed,
} from "@/lib/account-currency";
import type { AccountRecord } from "@/server/portfolioActions";
import { CurrencyRenameDialog } from "./currency-rename-dialog";
import { CurrencySelect } from "./currency-select";

function reasonText(use: CurrencyUse | undefined, isError: boolean) {
	if (use) return fixedCurrencyText(use);
	if (isError)
		return "JotTrade could not check if the currency can change. Close this form and open it again.";
	return "Checking if the currency can change…";
}

const canRename = ({ broker, brokerCurrency, currency }: CurrencyUse) =>
	!broker || (brokerCurrency !== null && brokerCurrency !== currency);

/** The currency of an account that holds amounts or syncs with a broker. */
export function FixedCurrency({
	account,
}: {
	account: Pick<AccountRecord, "id" | "name" | "currency">;
}) {
	const { data: use, isError } = useCurrencyUse(account.id);
	const reasonId = useId();
	return (
		<div className="space-y-1.5">
			<Label>Account currency</Label>
			<CurrencySelect
				label="Account currency"
				value={use?.currency ?? account.currency}
				disabled
				aria-describedby={reasonId}
			/>
			<p id={reasonId} className="text-xs text-muted-foreground">
				{reasonText(use, isError)}
			</p>
			{use && isCurrencyFixed(use) && canRename(use) && (
				<CurrencyRenameDialog account={account} use={use} />
			)}
		</div>
	);
}
