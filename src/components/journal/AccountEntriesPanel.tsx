import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AccountRequired } from "@/components/account/account-required";
import { Button } from "@/components/ui/button";
import { useAccountEntries } from "@/hooks/use-account-entries";
import { useMoney } from "@/hooks/use-money";
import {
	AccountEntriesView,
	AccountEntryKind,
	type AccountEntryRecord,
} from "@/lib/account-entry";
import { invalidateAccountEntryQueries } from "@/lib/query-keys";
import { deleteCashFlow } from "@/server/cashFlowActions";
import type { AccountRecord } from "@/server/portfolioActions";
import { AccountEntryForm } from "./account-entry-form";
import { AccountEntryList } from "./account-entry-list";

function useDeleteAccountEntry(onError: (message: string) => void) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: number) => deleteCashFlow({ data: { id } }),
		onSuccess: () => {
			invalidateAccountEntryQueries(queryClient);
			toast.success("Account entry deleted");
		},
		onError: (cause) =>
			onError(
				cause instanceof Error
					? cause.message
					: "The entry could not be deleted.",
			),
	});
}

/** The deposits and withdrawals, or the adjustments, of one account. Without `account`, of the active one. */
export function AccountEntriesPanel({
	mode,
	account,
}: {
	mode: AccountEntriesView;
	account?: AccountRecord;
}) {
	const entriesOf = (target: AccountRecord) => (
		<AccountEntries key={`${target.id}:${mode}`} mode={mode} account={target} />
	);
	return account ? (
		entriesOf(account)
	) : (
		<AccountRequired reason="Deposits, withdrawals and adjustments belong to one account.">
			{entriesOf}
		</AccountRequired>
	);
}

function AccountEntries({
	mode,
	account: { id: accountId, currency, archivedAt },
}: {
	mode: AccountEntriesView;
	account: AccountRecord;
}) {
	const { formatMoneyWithCode } = useMoney();
	const isAdjustment = mode === AccountEntriesView.Adjustments;
	const [editing, setEditing] = useState<AccountEntryRecord | null>(null);
	const [formKey, setFormKey] = useState(0);
	const [deleteError, setDeleteError] = useState<string | null>(null);
	const remove = useDeleteAccountEntry(setDeleteError);
	const query = useAccountEntries(accountId);
	const entries = query.data?.filter(
		(entry) => (entry.kind === AccountEntryKind.Adjustment) === isAdjustment,
	);
	const netFunded = entries?.reduce((sum, entry) => sum + entry.amount, 0);
	const finishEditing = () => {
		setEditing(null);
		setFormKey((key) => key + 1);
	};

	return (
		<section
			aria-label={
				isAdjustment ? "Account adjustments" : "Deposits and withdrawals"
			}
			className="space-y-4"
		>
			<p className="max-w-prose text-xs text-muted-foreground">
				{isAdjustment
					? "Adjustments change account balance and net P&L without changing trade statistics. Use a negative amount for a charge and a positive amount for a credit."
					: "Funding changes account balance without being counted as trading profit or loss."}
			</p>
			{(editing || !archivedAt) && (
				<AccountEntryForm
					key={editing?.id ?? `new-${formKey}`}
					accountId={accountId}
					currency={currency}
					isAdjustment={isAdjustment}
					editing={editing}
					onDone={finishEditing}
				/>
			)}
			{deleteError && (
				<p role="alert" className="text-sm text-warning">
					{deleteError}
				</p>
			)}
			{query.isError && (
				<div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
					The entries did not load.
					<Button variant="outline" size="sm" onClick={() => query.refetch()}>
						Retry
					</Button>
				</div>
			)}
			{!isAdjustment && netFunded !== undefined && (
				<p className="text-sm">
					Net funded {formatMoneyWithCode(netFunded, currency)}
				</p>
			)}
			{!query.isError && (
				<AccountEntryList
					portfolioId={accountId}
					entries={entries}
					currency={currency}
					emptyLabel={isAdjustment ? "adjustments" : "funding entries"}
					isDeleting={remove.isPending}
					onEdit={setEditing}
					onDelete={(id) => remove.mutate(id)}
				/>
			)}
		</section>
	);
}
