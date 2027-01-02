import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
	useDeleteImportFormat,
	useImportFormats,
	useRenameImportFormat,
	useSaveImportFormat,
} from "@/hooks/use-import-formats";
import { FORMAT_NAME_MAX, type SavedFormat, zoneText } from "@/lib/csv-format";

function RenameForm({
	saved,
	onClose,
}: {
	saved: SavedFormat;
	onClose: () => void;
}) {
	const [name, setName] = useState(saved.name);
	const rename = useRenameImportFormat();
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (name.trim())
			rename.mutate(
				{ id: saved.id, name: name.trim() },
				{ onSuccess: onClose },
			);
	};
	return (
		<form onSubmit={submit} className="basis-full space-y-2">
			<div className="flex flex-wrap gap-2">
				<Input
					aria-label={`New name of ${saved.name}`}
					className="w-64 max-w-full"
					value={name}
					maxLength={FORMAT_NAME_MAX}
					onChange={(event) => setName(event.target.value)}
				/>
				<Button type="submit" disabled={rename.isPending || !name.trim()}>
					{rename.isPending ? "Saving…" : "Save name"}
				</Button>
				<Button type="button" variant="ghost" onClick={onClose}>
					Cancel
				</Button>
			</div>
			{rename.error && (
				<p role="alert" className="text-sm text-warning">
					{rename.error.message}
				</p>
			)}
		</form>
	);
}

function FormatRow({ saved }: { saved: SavedFormat }) {
	const [isEditing, setIsEditing] = useState(false);
	const remove = useDeleteImportFormat();
	const restore = useSaveImportFormat();
	const { name, format } = saved;
	const handleDelete = () =>
		remove.mutate(saved.id, {
			onSuccess: () =>
				toast.success(`“${name}” is deleted.`, {
					action: {
						label: "Undo",
						onClick: () =>
							restore.mutate(
								{ name, format },
								{ onError: (error) => toast.error(error.message) },
							),
					},
				}),
			onError: (error) => toast.error(error.message),
		});
	return (
		<li className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
			<div className="min-w-0 flex-1 text-sm">
				<p className="break-words">{name}</p>
				<p className="text-muted-foreground">
					{format.labels.length} columns{zoneText(format)}
				</p>
			</div>
			<Button
				variant="outline"
				aria-expanded={isEditing}
				aria-label={`Rename ${name}`}
				onClick={() => setIsEditing(!isEditing)}
			>
				Rename
			</Button>
			<Button
				variant="destructive-outline"
				aria-label={`Delete ${name}`}
				disabled={remove.isPending}
				onClick={handleDelete}
			>
				Delete
			</Button>
			{isEditing && (
				<RenameForm saved={saved} onClose={() => setIsEditing(false)} />
			)}
		</li>
	);
}

/** The columns that the trader matched for the CSV files of other brokers. */
export function ImportFormats() {
	const { data: formats, isError, isPending, refetch } = useImportFormats();
	return (
		<section
			aria-label="Saved matchings"
			className="space-y-3 rounded-lg bg-card p-4"
		>
			<SectionHeading title="Saved matchings" />
			{formats && formats.length > 0 && (
				<p className="max-w-prose text-sm text-muted-foreground">
					How JotTrade reads the CSV files of your other brokers. A change here
					does not change a trade that you imported.
				</p>
			)}
			{isPending && (
				<div>
					<output className="sr-only">Loading saved matchings</output>
					<Skeleton className="h-9 w-full" />
				</div>
			)}
			{isError && (
				<div role="alert" className="flex items-center gap-3 text-sm">
					<span className="text-warning">
						Your saved matchings did not load.
					</span>
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						Try again
					</Button>
				</div>
			)}
			{formats?.length === 0 && (
				<p className="text-sm">
					No saved matchings. You can save one when you import a CSV file from
					another broker.
				</p>
			)}
			{formats && formats.length > 0 && (
				<ul className="divide-y divide-border">
					{formats.map((saved) => (
						<FormatRow key={saved.id} saved={saved} />
					))}
				</ul>
			)}
		</section>
	);
}
