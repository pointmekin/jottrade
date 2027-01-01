import { Pencil } from "lucide-react";
import { EmptyField } from "@/components/empty-state";
import { DeleteEntryDialog } from "@/components/journal/delete-entry-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMoney } from "@/hooks/use-money";
import {
	deviceToday,
	entryDayText,
	isReceived,
	PROP_ENTRY_LABEL,
	type PropEntryRecord,
} from "@/lib/prop-entry";

type RowActions = {
	isDeleting: boolean;
	onEdit: (id: number) => void;
	onDelete: (id: number) => void;
};

function PropEntryRow({
	entry,
	isDeleting,
	onEdit,
	onDelete,
}: { entry: PropEntryRecord } & RowActions) {
	const { formatMoneyWithCode } = useMoney();
	const signed = isReceived(entry.kind) ? entry.amount : -entry.amount;
	const amount = formatMoneyWithCode(signed, entry.currency, { signed: true });
	const day = entryDayText(entry.occurredOn, deviceToday());
	return (
		<li className="flex items-center justify-between gap-4 py-3">
			<div className="min-w-0">
				<div className="flex flex-wrap items-center gap-2">
					<p className="text-sm tabular-nums">{amount}</p>
					<Badge variant="secondary">{PROP_ENTRY_LABEL[entry.kind]}</Badge>
				</div>
				<p className="mt-1 flex gap-3 text-xs text-muted-foreground">
					<span className="shrink-0">{day}</span>
					{entry.note && (
						<span className="truncate text-pen">{entry.note}</span>
					)}
				</p>
			</div>
			<div className="flex shrink-0">
				<Button
					variant="ghost"
					size="icon"
					aria-label="Edit entry"
					onClick={() => onEdit(entry.id)}
				>
					<Pencil className="size-4" />
				</Button>
				<DeleteEntryDialog
					title={`Delete this ${PROP_ENTRY_LABEL[entry.kind].toLowerCase()}?`}
					amount={amount}
					day={day}
					effect="The totals change too."
					isDeleting={isDeleting}
					onDelete={() => onDelete(entry.id)}
				/>
			</div>
		</li>
	);
}

export function PropEntryList({
	entries,
	...actions
}: { entries: PropEntryRecord[] } & RowActions) {
	if (entries.length === 0)
		return (
			<EmptyField className="min-h-28">No fees or payouts recorded.</EmptyField>
		);
	return (
		<ul className="divide-y divide-border">
			{entries.map((entry) => (
				<PropEntryRow key={entry.id} entry={entry} {...actions} />
			))}
		</ul>
	);
}
