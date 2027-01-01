import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { CurrencySelect } from "@/components/account/currency-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	deviceToday,
	PROP_ENTRY_LABEL,
	type PropEntryInput,
	PropEntryKind,
	type PropEntryRecord,
	propEntrySchema,
} from "@/lib/prop-entry";
import { QueryKey } from "@/lib/query-keys";
import { addPropEntry, updatePropEntry } from "@/server/propEntryActions";

const schema = propEntrySchema(deviceToday);

const initialDraft = (currency: string, entry?: PropEntryRecord) => ({
	kind: entry?.kind ?? PropEntryKind.ChallengeFee,
	amount: entry ? String(entry.amount) : "",
	currency: entry?.currency ?? currency,
	occurredOn: entry?.occurredOn ?? deviceToday(),
	note: entry?.note ?? "",
});

type Draft = ReturnType<typeof initialDraft>;

const checkDraft = (draft: Draft) =>
	schema.safeParse({
		...draft,
		amount: draft.amount === "" ? undefined : Number(draft.amount),
	});

function useSavePropEntry(
	portfolioId: number,
	entryId: number | undefined,
	onSaved: () => void,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: PropEntryInput) =>
			entryId
				? updatePropEntry({ data: { ...input, id: entryId } })
				: addPropEntry({ data: { ...input, portfolioId } }),
		onSuccess: async (_, { kind }) => {
			// The next edit starts with what the list shows, so the form waits for the new list.
			await queryClient.invalidateQueries({ queryKey: [QueryKey.PropEntries] });
			toast.success(
				`${PROP_ENTRY_LABEL[kind]} ${entryId ? "updated" : "added"}`,
			);
			onSaved();
		},
		// A toast, because the trader can close the form before the answer comes.
		onError: (_, { kind }) => {
			toast.error(
				`The ${PROP_ENTRY_LABEL[kind].toLowerCase()} was not saved. Check the list, then try again.`,
			);
			queryClient.invalidateQueries({ queryKey: [QueryKey.PropEntries] });
		},
	});
}

function KindSelect({
	id,
	value,
	onChange,
}: {
	id: string;
	value: PropEntryKind;
	onChange: (kind: PropEntryKind) => void;
}) {
	return (
		<Select
			value={value}
			onValueChange={(kind) => onChange(kind as PropEntryKind)}
		>
			<SelectTrigger id={id} className="w-full">
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{Object.values(PropEntryKind).map((kind) => (
					<SelectItem key={kind} value={kind}>
						{PROP_ENTRY_LABEL[kind]}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

/** Remount with a new `key` to start another entry. */
export function PropEntryForm({
	portfolioId,
	currency,
	editing,
	onDone,
}: {
	portfolioId: number;
	/** What a new entry starts with. */
	currency: string;
	editing?: PropEntryRecord;
	onDone: () => void;
}) {
	const id = useId();
	const amountRef = useRef<HTMLInputElement>(null);
	const isEditing = editing !== undefined;
	const [draft, setDraft] = useState(() => initialDraft(currency, editing));
	const [error, setError] = useState<string | null>(null);
	const save = useSavePropEntry(portfolioId, editing?.id, onDone);
	const patch = (next: Partial<Draft>) => setDraft({ ...draft, ...next });

	// The row can be far below the form, also out of view on a phone.
	useEffect(() => {
		if (isEditing) amountRef.current?.focus();
	}, [isEditing]);

	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (save.isPending) return;
		const checked = checkDraft(draft);
		if (!checked.success) {
			setError(checked.error.issues[0].message);
			return;
		}
		setError(null);
		save.mutate(checked.data);
	};

	return (
		<div className="@container space-y-4">
			<form
				noValidate
				onSubmit={submit}
				className="grid grid-cols-2 items-end gap-3 @xl:grid-cols-[9rem_1fr_7rem_9.5rem]"
			>
				<fieldset disabled={save.isPending} className="contents">
					<div className="col-span-2 grid gap-2 @xl:col-span-1">
						<Label htmlFor={`${id}-kind`}>Type</Label>
						<KindSelect
							id={`${id}-kind`}
							value={draft.kind}
							onChange={(kind) => patch({ kind })}
						/>
					</div>
					<div className="grid gap-2">
						<Label htmlFor={`${id}-amount`}>Amount</Label>
						<Input
							ref={amountRef}
							id={`${id}-amount`}
							type="number"
							inputMode="decimal"
							step="0.01"
							placeholder="99.00"
							value={draft.amount}
							onChange={(event) => patch({ amount: event.target.value })}
						/>
					</div>
					<div className="grid gap-2">
						<Label htmlFor={`${id}-currency`}>Currency</Label>
						<CurrencySelect
							id={`${id}-currency`}
							label="Currency"
							value={draft.currency}
							onChange={(code) => patch({ currency: code })}
						/>
					</div>
					<div className="col-span-2 grid gap-2 @xl:col-span-1">
						<Label htmlFor={`${id}-date`}>Date</Label>
						<Input
							id={`${id}-date`}
							type="date"
							max={deviceToday()}
							value={draft.occurredOn}
							onChange={(event) => patch({ occurredOn: event.target.value })}
						/>
					</div>
					<div className="col-span-full flex items-end gap-3">
						<div className="grid min-w-0 flex-1 gap-2">
							<Label htmlFor={`${id}-note`}>Note</Label>
							<Input
								id={`${id}-note`}
								value={draft.note}
								maxLength={280}
								placeholder="Firm, size and phase"
								onChange={(event) => patch({ note: event.target.value })}
							/>
						</div>
						{isEditing && (
							<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label="Cancel editing"
								onClick={onDone}
							>
								<X className="size-4" />
							</Button>
						)}
						<Button type="submit">{isEditing ? "Save" : "Add"}</Button>
					</div>
				</fieldset>
			</form>
			{error && (
				<p role="alert" className="text-sm text-warning">
					{error}
				</p>
			)}
		</div>
	);
}
