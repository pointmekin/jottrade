import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AccountEntriesSkeleton } from "@/components/journal/account-entry-list";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { usePropEntries } from "@/hooks/use-prop-entries";
import { isPropAccount } from "@/lib/prop-entry";
import { QueryKey } from "@/lib/query-keys";
import type { AccountRecord } from "@/server/portfolioActions";
import { deletePropEntry } from "@/server/propEntryActions";
import { PropEntryForm } from "./prop-entry-form";
import { PropEntryList } from "./prop-entry-list";
import { PropTotals } from "./prop-totals";

function useDeletePropEntry() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: number) => deletePropEntry({ data: { id } }),
		onSuccess: () => toast.success("Entry deleted"),
		onError: () =>
			toast.error("The entry was not deleted. Reload the page and try again."),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: [QueryKey.PropEntries] }),
	});
}

/** The fees and payouts of one prop account. */
export function PropEntries({ account }: { account: AccountRecord }) {
	const [form, setForm] = useState<{ number: number; entryId?: number }>({
		number: 0,
	});
	const query = usePropEntries();
	const remove = useDeletePropEntry();
	const entries = query.data?.filter(
		({ portfolioId }) => portfolioId === account.id,
	);
	// Gone when the trader deletes the entry that the form shows.
	const editing = entries?.find(({ id }) => id === form.entryId);
	const openForm = (entryId?: number) =>
		setForm(({ number }) => ({ number: number + 1, entryId }));
	// An answer can come late, when the trader already opened another form.
	const closeForm = () =>
		setForm((current) =>
			current.number === form.number ? { number: current.number + 1 } : current,
		);

	return (
		<section aria-label="Fees and payouts" className="space-y-4">
			<p className="max-w-prose text-xs text-muted-foreground">
				What you paid to the prop firm, and what you got from it. This money
				changes no balance, result or limit. If you clear the prop limits of
				this account, JotTrade keeps the list and hides it.
			</p>
			<PropEntryForm
				key={`${form.number}-${editing?.id ?? "new"}`}
				portfolioId={account.id}
				currency={account.currency}
				editing={editing}
				onDone={closeForm}
			/>
			{query.isError && (
				<div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
					The fees and payouts did not load.
					<Button variant="outline" size="sm" onClick={() => query.refetch()}>
						Retry
					</Button>
				</div>
			)}
			{entries && <PropTotals entries={entries} />}
			{entries && (
				<PropEntryList
					entries={entries}
					isDeleting={remove.isPending}
					onEdit={openForm}
					onDelete={(id) => remove.mutate(id)}
				/>
			)}
			{query.isPending && <AccountEntriesSkeleton />}
		</section>
	);
}

/** Shows when two prop accounts have entries. With one, its own list has the same figures. */
export function AllPropTotals() {
	const { accounts } = useAccounts();
	const { data = [] } = usePropEntries();
	const propIds = new Set(
		accounts.filter(isPropAccount).map((account) => account.id),
	);
	const entries = data.filter(({ portfolioId }) => propIds.has(portfolioId));
	const count = new Set(entries.map(({ portfolioId }) => portfolioId)).size;
	if (count < 2) return null;
	return (
		<section
			aria-label="Fees and payouts of all prop accounts"
			className="space-y-3 pt-4"
		>
			<SectionHeading
				title="All prop accounts"
				detail={`Fees and payouts of ${count} accounts`}
			/>
			<PropTotals entries={entries} />
		</section>
	);
}
