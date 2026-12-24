import { format } from "date-fns";
import { Pencil, Trash2 } from "lucide-react";
import { EmptyField } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AccountEntryKind, type AccountEntryRecord } from "@/lib/account-entry";
import { formatMoney } from "@/lib/currency";

const SKELETON_KEYS = ["entry-1", "entry-2", "entry-3", "entry-4"];

const KIND_LABELS: Record<AccountEntryKind, string> = {
	[AccountEntryKind.Deposit]: "Deposit",
	[AccountEntryKind.Withdrawal]: "Withdrawal",
	[AccountEntryKind.Adjustment]: "Adjustment",
};

function AccountEntriesSkeleton() {
	return (
		<ul className="divide-y divide-border">
			{SKELETON_KEYS.map((key) => (
				<li key={key} className="flex items-center justify-between gap-4 py-3">
					<div className="space-y-2">
						<Skeleton className="h-4 w-40" />
						<Skeleton className="h-3 w-56" />
					</div>
					<Skeleton className="h-8 w-16" />
				</li>
			))}
		</ul>
	);
}

function AccountEntryItem({
	entry,
	currency,
	isDeleting,
	onEdit,
	onDelete,
}: {
	entry: AccountEntryRecord;
	currency: string;
	isDeleting: boolean;
	onEdit: () => void;
	onDelete: () => void;
}) {
	return (
		<li className="flex items-center justify-between gap-4 py-3">
			<div className="min-w-0">
				<div className="flex flex-wrap items-center gap-2">
					<p className="text-sm">
						{formatMoney(entry.amount, currency, { signed: true })}
					</p>
					<Badge variant="secondary">{KIND_LABELS[entry.kind]}</Badge>
				</div>
				<p className="mt-1 flex gap-3 text-xs text-muted-foreground">
					<span className="shrink-0">
						{format(new Date(entry.occurredAt), "dd MMM yyyy, HH:mm")}
					</span>
					{entry.note && <span className="truncate">{entry.note}</span>}
				</p>
			</div>
			<div className="flex shrink-0">
				<Button
					variant="ghost"
					size="icon"
					aria-label="Edit entry"
					onClick={onEdit}
				>
					<Pencil className="size-4" />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					aria-label="Delete entry"
					disabled={isDeleting}
					onClick={onDelete}
				>
					<Trash2 className="size-4" />
				</Button>
			</div>
		</li>
	);
}

export function AccountEntryList({
	entries,
	currency,
	emptyLabel,
	isDeleting,
	onEdit,
	onDelete,
}: {
	/** Undefined while they load. */
	entries: AccountEntryRecord[] | undefined;
	currency: string;
	emptyLabel: string;
	isDeleting: boolean;
	onEdit: (entry: AccountEntryRecord) => void;
	onDelete: (id: number) => void;
}) {
	if (!entries) return <AccountEntriesSkeleton />;
	if (entries.length === 0) {
		return (
			<EmptyField className="min-h-28">No {emptyLabel} recorded.</EmptyField>
		);
	}
	return (
		<ul className="divide-y divide-border">
			{entries.map((entry) => (
				<AccountEntryItem
					key={entry.id}
					entry={entry}
					currency={currency}
					isDeleting={isDeleting}
					onEdit={() => onEdit(entry)}
					onDelete={() => onDelete(entry.id)}
				/>
			))}
		</ul>
	);
}
