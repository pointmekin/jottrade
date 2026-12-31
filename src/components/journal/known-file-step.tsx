import type { FormEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useSavedSymbols } from "@/hooks/use-saved-symbols";
import {
	type DraftView,
	type FileDraft,
	formatToSave,
	viewOf,
} from "@/lib/csv-draft";
import type { CsvFormat } from "@/lib/csv-format";
import { CsvFirstRows } from "./csv-first-rows";

export type KnownFileProps = {
	draft: FileDraft;
	pending: boolean;
	onChange: (draft: FileDraft) => void;
	onBack: () => void;
	onCheck: (format: CsvFormat) => void;
};

/** The step for a file whose columns JotTrade knows: what the file is, and only what it does not say. */
export function KnownFileStep({
	draft,
	pending,
	onBack,
	onCheck,
	title,
	facts,
	questions,
}: Omit<KnownFileProps, "onChange"> & {
	title: string;
	facts: (view: DraftView) => ReactNode;
	questions: (view: DraftView) => ReactNode;
}) {
	const { data: savedSymbols = [] } = useSavedSymbols();
	const view = viewOf(draft, savedSymbols);
	const isReady = !view.conflict && !view.missing.length;
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (isReady) onCheck(formatToSave(draft, view));
	};
	return (
		<form aria-label={title} className="space-y-4" onSubmit={submit}>
			<div className="space-y-1 text-sm">{facts(view)}</div>
			<div className="space-y-3 rounded-lg bg-side p-4">{questions(view)}</div>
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
			<div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
				<output className="mr-auto text-sm">
					{view.missing.length > 0 &&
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
