import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useCurrencyUse } from "@/hooks/use-currency-use";
import {
	amountsText,
	type CurrencyUse,
	currencyProblem,
	onlyCurrency,
} from "@/lib/account-currency";
import { formatMoney } from "@/lib/currency";
import { type AccountRecord, updateAccount } from "@/server/portfolioActions";
import { CurrencySelect } from "./currency-select";

const EXAMPLE = 500;

/** Says what changes, or why it cannot change. */
function RenameEffect({ use, to }: { use: CurrencyUse; to: string }) {
	const problem = currencyProblem(use, to, true);
	if (problem)
		return (
			<p role="alert" className="text-sm text-warning">
				{problem}
			</p>
		);
	const amounts = amountsText(use);
	return (
		<p className="text-sm">
			The amounts are already in {to}. Change only the name of the currency
			{amounts && ` for ${amounts}`}: {formatMoney(EXAMPLE, use.currency)}{" "}
			becomes {formatMoney(EXAMPLE, to)}.
		</p>
	);
}

export function CurrencyRenameDialog({
	account,
	use,
}: {
	account: Pick<AccountRecord, "id" | "name">;
	use: CurrencyUse;
}) {
	const queryClient = useQueryClient();
	const [isOpen, setIsOpen] = useState(false);
	const only = onlyCurrency(use);
	const [chosen, setChosen] = useState("");
	const to = only ?? chosen;
	const check = useCurrencyUse(account.id, {
		currency: to,
		enabled: isOpen && to !== "",
	});
	const isAllowed =
		check.data !== undefined && currencyProblem(check.data, to, true) === null;

	const rename = useMutation({
		mutationFn: () =>
			updateAccount({
				data: { id: account.id, currency: to, isCurrencyRename: true },
			}),
		onSuccess: () => {
			// Each page shows money of this account.
			void queryClient.invalidateQueries();
			toast.success(`${account.name} is in ${to} now`);
			setIsOpen(false);
		},
	});
	const error = check.error ?? rename.error;

	return (
		<AlertDialog
			open={isOpen}
			onOpenChange={(next) => {
				if (rename.isPending) return;
				setChosen("");
				rename.reset();
				setIsOpen(next);
			}}
		>
			<AlertDialogTrigger asChild>
				<Button type="button" variant="outline">
					{only ? `Set back to ${only}` : "Correct a wrong currency"}
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent className="border-border bg-popover text-popover-foreground">
				<AlertDialogHeader>
					<AlertDialogTitle>
						Correct the currency of {account.name}?
					</AlertDialogTitle>
					<AlertDialogDescription>
						Do this only when {use.currency} was a wrong choice. JotTrade does
						not convert an amount.
					</AlertDialogDescription>
				</AlertDialogHeader>
				{!only && (
					<div className="space-y-1.5">
						<Label>The amounts are already in</Label>
						<CurrencySelect
							label="The amounts are already in"
							value={chosen}
							without={use.currency}
							onChange={setChosen}
							disabled={rename.isPending}
						/>
					</div>
				)}
				{check.data && <RenameEffect use={check.data} to={to} />}
				{error && (
					<p role="alert" className="text-sm text-warning">
						{error.message}
					</p>
				)}
				<AlertDialogFooter>
					<AlertDialogCancel disabled={rename.isPending}>
						Cancel
					</AlertDialogCancel>
					<AlertDialogAction
						disabled={!isAllowed || rename.isPending}
						onClick={(event) => {
							event.preventDefault();
							rename.mutate();
						}}
					>
						{rename.isPending ? "Saving…" : "Change only the name"}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
