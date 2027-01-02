import { type FormEvent, useState } from "react";
import { ContractInputs } from "@/components/journal/contract-fields";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
	useDeleteSavedSymbol,
	useSavedSymbols,
	useSaveSymbol,
} from "@/hooks/use-saved-symbols";
import {
	type ContractValues,
	contractInputOf,
	describeContract,
	type SavedSymbol,
	saveSymbolSchema,
	valuesOfSaved,
} from "@/lib/contract";
import { SettingsSection } from "./settings-section";

function SymbolForm({
	saved,
	onClose,
}: {
	saved: SavedSymbol;
	onClose: () => void;
}) {
	const [values, setValues] = useState<ContractValues>(() =>
		valuesOfSaved(saved),
	);
	const [isChecked, setIsChecked] = useState(false);
	const save = useSaveSymbol();
	const input = contractInputOf(saved.symbol, values);
	const { error } = saveSymbolSchema.safeParse(input);
	const messageOf = (name: string) =>
		isChecked
			? error?.issues.find(({ path }) => path[0] === name)?.message
			: undefined;
	const submit = (event: FormEvent) => {
		event.preventDefault();
		setIsChecked(true);
		if (!error) save.mutate(input, { onSuccess: onClose });
	};
	return (
		<form
			onSubmit={submit}
			aria-label={`Change ${saved.symbol}`}
			className="max-w-md space-y-3 pt-2 pb-3"
		>
			<ContractInputs
				values={values}
				onChange={(patch) => setValues({ ...values, ...patch })}
				errors={{
					pointValue: messageOf("pointValue"),
					tickSize: messageOf("tickSize"),
					confirmedUnitQuoteCurrency: messageOf("quoteCurrency"),
				}}
			/>
			{save.error && (
				<p role="alert" className="text-sm text-warning">
					{save.error.message}
				</p>
			)}
			<div className="flex gap-2">
				<Button type="submit" disabled={save.isPending}>
					{save.isPending ? "Saving…" : "Save symbol"}
				</Button>
				<Button type="button" variant="ghost" onClick={onClose}>
					Cancel
				</Button>
			</div>
		</form>
	);
}

function RemoveSymbol({ saved }: { saved: SavedSymbol }) {
	const remove = useDeleteSavedSymbol();
	return (
		<>
			<AlertDialog>
				<AlertDialogTrigger asChild>
					<Button
						variant="destructive-outline"
						disabled={remove.isPending}
						aria-label={`Remove ${saved.symbol}`}
					>
						Remove
					</Button>
				</AlertDialogTrigger>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{`Remove ${saved.symbol}?`}</AlertDialogTitle>
						<AlertDialogDescription>
							Your next trade in this symbol starts without this contract. The
							trades in your journal stay the same.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction onClick={() => remove.mutate(saved.id)}>
							Remove symbol
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
			{remove.error && (
				<p role="alert" className="basis-full text-sm text-warning">
					{remove.error.message}
				</p>
			)}
		</>
	);
}

function SymbolRow({ saved }: { saved: SavedSymbol }) {
	const [isEditing, setIsEditing] = useState(false);
	const values = valuesOfSaved(saved);
	return (
		<li className="py-2">
			<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
				<div className="min-w-0 flex-1 text-sm">
					<p className="break-words">{saved.symbol}</p>
					<p className="text-muted-foreground">
						{describeContract(values)}
						{saved.tickSize && `, steps of ${saved.tickSize}`}
					</p>
				</div>
				<Button
					variant="outline"
					aria-expanded={isEditing}
					aria-label={`Change ${saved.symbol}`}
					onClick={() => setIsEditing(!isEditing)}
				>
					Change
				</Button>
				<RemoveSymbol saved={saved} />
			</div>
			{isEditing && (
				<SymbolForm saved={saved} onClose={() => setIsEditing(false)} />
			)}
		</li>
	);
}

export function SavedSymbolsSettings() {
	const { data: symbols, isError, isPending, refetch } = useSavedSymbols();
	return (
		<SettingsSection title="Saved symbols" isPanel>
			<p className="max-w-prose text-sm text-muted-foreground">
				Log trade fills in these contracts for you. A change here is for new
				trades only. The trades in your journal stay the same.
			</p>
			{isPending && (
				<div className="space-y-2">
					<output className="sr-only">Loading saved symbols</output>
					<Skeleton className="h-9 w-full" />
					<Skeleton className="h-9 w-full" />
				</div>
			)}
			{isError && (
				<div role="alert" className="flex items-center gap-3 text-sm">
					<span className="text-warning">Your saved symbols did not load.</span>
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						Try again
					</Button>
				</div>
			)}
			{symbols?.length === 0 && (
				<p className="text-sm text-muted-foreground">
					No saved symbols yet. When you log a symbol that JotTrade does not
					know, enter its contract and press “Use this for your next trades”.
				</p>
			)}
			{symbols && symbols.length > 0 && (
				<ul className="divide-y divide-border">
					{symbols.map((saved) => (
						<SymbolRow key={saved.id} saved={saved} />
					))}
				</ul>
			)}
		</SettingsSection>
	);
}
