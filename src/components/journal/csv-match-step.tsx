import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccounts } from "@/hooks/use-accounts";
import { useImportFormats } from "@/hooks/use-import-formats";
import { useSavedSymbols } from "@/hooks/use-saved-symbols";
import {
	type DraftView,
	type FileDraft,
	formatToSave,
	viewOf,
	withHeaderRow,
} from "@/lib/csv-draft";
import {
	type CsvFormat,
	FORMAT_NAME_MAX,
	hasSameColumns,
	RowKind,
	type SavedFormat,
	zoneText,
} from "@/lib/csv-format";
import { plural } from "@/lib/risk-rule-format";
import { CsvAnswers } from "./csv-answers";
import { CsvChoice } from "./csv-choice";
import { CsvColumns } from "./csv-columns";
import { CsvFirstRows } from "./csv-first-rows";

const HEADER_CHOICES = 30;

function HeaderRow({
	draft,
	onChange,
}: {
	draft: FileDraft;
	onChange: (draft: FileDraft) => void;
}) {
	const options = draft.records
		.slice(0, HEADER_CHOICES)
		.flatMap((record, index) => {
			const cells = record.filter((cell) => cell.trim());
			return cells.length > 1
				? [
						[
							String(index + 1),
							`Row ${index + 1}: ${cells.slice(0, 4).join(", ").slice(0, 60)}`,
						] as const,
					]
				: [];
		});
	const [problem, setProblem] = useState<string | null>(null);
	const choose = (row: number) => {
		try {
			onChange(withHeaderRow(draft, row));
			setProblem(null);
		} catch (error) {
			setProblem(
				error instanceof Error ? error.message : "Choose another row.",
			);
		}
	};
	return (
		<div className="space-y-1">
			<CsvChoice
				label="The names of the columns are in"
				options={options}
				value={String(draft.headerRow)}
				onChange={(row) => row && choose(Number(row))}
			/>
			{problem && (
				<p role="alert" className="text-xs text-warning">
					{problem}
				</p>
			)}
		</div>
	);
}

function SaveName({
	draft,
	problem,
	onChange,
}: {
	draft: FileDraft;
	problem: string | null;
	onChange: (name: string) => void;
}) {
	const id = useId();
	return (
		<div className="space-y-1">
			<label htmlFor={id} className="block text-sm">
				Save this matching as
			</label>
			<Input
				id={id}
				value={draft.name}
				maxLength={FORMAT_NAME_MAX}
				placeholder="The name of your platform"
				aria-invalid={Boolean(problem)}
				aria-describedby={`${id}-detail`}
				onChange={(event) => onChange(event.target.value)}
			/>
			<p
				id={`${id}-detail`}
				className={
					problem ? "text-xs text-warning" : "text-xs text-muted-foreground"
				}
			>
				{problem ??
					"The next file with these columns starts with it. Leave it empty to save nothing."}
			</p>
		</div>
	);
}

const nameProblem = (draft: FileDraft, saved: SavedFormat[]) =>
	saved.some(
		({ name, format }) =>
			name === draft.name.trim() &&
			!hasSameColumns(format.labels, draft.format.labels),
	)
		? "You have a matching with this name for other columns. Choose another name."
		: null;

function Intro({ draft, view }: { draft: FileDraft; view: DraftView }) {
	const { accounts } = useAccounts();
	const account = accounts.find(({ id }) => id === draft.portfolioId)?.name;
	return (
		<div className="space-y-1 text-sm">
			<p>
				{`${draft.fileName}, ${plural(view.table.rows.length, "row")}, goes to ${account}.`}
			</p>
			{draft.note && <p>{draft.note}</p>}
			<p className="text-muted-foreground">
				{draft.savedName &&
					`This file has the columns of your matching “${draft.savedName}”${zoneText(view.format)}. Check that it is still right.`}
				{!draft.savedName &&
					"JotTrade matched the columns that it knows. Check them, and answer what is open."}
			</p>
		</div>
	);
}

/** The trader says which column is which. Nothing is read from the file without an answer. */
export function CsvMatchStep({
	draft,
	pending,
	onChange,
	onBack,
	onCheck,
}: {
	draft: FileDraft;
	pending: boolean;
	onChange: (draft: FileDraft) => void;
	onBack: () => void;
	onCheck: (format: CsvFormat) => void;
}) {
	const { data: savedSymbols = [] } = useSavedSymbols();
	const { data: savedFormats = [] } = useImportFormats();
	const view = viewOf(draft, savedSymbols);
	const problem = nameProblem(draft, savedFormats);
	const isReady = !view.conflict && !view.missing.length && !problem;
	const isFills = view.format.rowKind === RowKind.Fills;
	const patch = (change: Partial<CsvFormat>) =>
		onChange({ ...draft, format: { ...draft.format, ...change } });
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (isReady) onCheck(formatToSave(draft, view));
	};
	return (
		<form
			aria-label="Match the columns"
			className="space-y-4"
			onSubmit={submit}
		>
			<Intro draft={draft} view={view} />
			<HeaderRow draft={draft} onChange={onChange} />
			<CsvColumns
				table={view.table}
				columns={draft.format.columns}
				onChange={(columns) => patch({ columns })}
			/>
			<CsvAnswers format={view.format} facts={view.facts} onChange={patch} />
			{view.conflict && (
				<p
					role="alert"
					className="rounded-lg bg-warning-wash p-3 text-sm text-warning"
				>
					{view.conflict}
				</p>
			)}
			{view.firstRows.length > 0 && (
				<CsvFirstRows
					rows={view.firstRows}
					portfolioId={draft.portfolioId}
					currency={draft.currency}
				/>
			)}
			<SaveName
				draft={draft}
				problem={problem}
				onChange={(name) => onChange({ ...draft, name })}
			/>
			<div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
				<output className="mr-auto text-sm">
					{view.missing.length > 0 &&
						!isFills &&
						`Still needed: ${view.missing.join(", ")}.`}
				</output>
				<Button type="button" variant="outline" onClick={onBack}>
					Choose another file
				</Button>
				<Button type="submit" disabled={pending || !isReady}>
					{pending ? "Checking…" : "Check the trades"}
				</Button>
			</div>
		</form>
	);
}
