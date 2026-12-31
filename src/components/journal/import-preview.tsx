import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RowKind } from "@/lib/csv-format";
import { rowsToRead } from "@/lib/csv-review";
import type { ImportDecision, ImportReceipt } from "@/lib/import-batch";
import { buildImportPlan } from "@/lib/import-plan";
import { summarizeImport } from "@/lib/import-reconciliation";
import type { CsvRow } from "@/lib/import-values";
import { ImportBulkChoices } from "./import-bulk-choices";
import { ImportDecisionRow } from "./import-decision-row";
import { FileFactsNote, ImportSummaryFacts } from "./import-summary-facts";

const PAGE_SIZE = 25;

function backText(format: ImportReceipt["format"]) {
	if (!format) return "Cancel";
	return format.platform ? "Back to the time zone" : "Back to the columns";
}

export function ImportPreview({
	batch,
	pending,
	onCancel,
	onConfirm,
	onRepair,
}: {
	batch: ImportReceipt;
	pending: boolean;
	onCancel: () => void;
	onConfirm: (decisions: ImportDecision[]) => void;
	onRepair: (rowNumber: number, source: CsvRow) => void;
}) {
	const [decisions, setDecisions] = useState<Record<number, ImportDecision>>(
		{},
	);
	const [page, setPage] = useState(0);
	const selected = Object.values(decisions);
	let error: string | null = null;
	let summary = batch.summary;
	try {
		const plan = buildImportPlan(batch.rows, selected);
		summary = summarizeImport(
			batch.rows.map((row, index) => ({ ...row, action: plan[index].action })),
			plan,
		);
	} catch (cause) {
		error =
			cause instanceof Error ? cause.message : "Resolve every source record.";
	}
	const { format } = batch;
	const columns = format?.platform
		? format.labels
		: format && Object.values(format.columns);
	const allRows = batch.format ? rowsToRead(batch.rows) : batch.rows;
	const rows = allRows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
	return (
		<div className="space-y-3">
			<p className="text-sm">
				{batch.fileName} · pinned account #{batch.portfolioId} ·{" "}
				{batch.sourceCurrency}
			</p>
			<ImportSummaryFacts batch={batch} summary={summary} />
			{batch.format && <FileFactsNote format={batch.format} batch={batch} />}
			{batch.format && (
				<ImportBulkChoices
					rows={batch.rows}
					decisions={decisions}
					onDecide={(more) => setDecisions({ ...decisions, ...more })}
				/>
			)}
			{error && <p className="text-xs text-warning">{error}</p>}
			<ul className="space-y-2">
				{rows.map((row) => (
					<ImportDecisionRow
						key={row.rowNumber}
						row={row}
						columns={columns ?? undefined}
						isOfFills={format?.rowKind === RowKind.Fills}
						currency={batch.sourceCurrency}
						decision={decisions[row.rowNumber]}
						pending={pending}
						onDecision={(decision) =>
							setDecisions({ ...decisions, [row.rowNumber]: decision })
						}
						onRepair={onRepair}
					/>
				))}
			</ul>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex items-center gap-2">
					<Button
						size="sm"
						variant="outline"
						disabled={page === 0}
						onClick={() => setPage(page - 1)}
					>
						Previous
					</Button>
					<span className="text-xs">
						{page + 1} / {Math.max(1, Math.ceil(allRows.length / PAGE_SIZE))}
					</span>
					<Button
						size="sm"
						variant="outline"
						disabled={(page + 1) * PAGE_SIZE >= allRows.length}
						onClick={() => setPage(page + 1)}
					>
						Next
					</Button>
				</div>
				<div className="flex gap-2">
					<Button variant="outline" disabled={pending} onClick={onCancel}>
						{backText(format)}
					</Button>
					<Button
						disabled={pending || Boolean(error)}
						onClick={() => onConfirm(selected)}
					>
						{pending ? "Saving…" : "Apply import"}
					</Button>
				</div>
			</div>
		</div>
	);
}
