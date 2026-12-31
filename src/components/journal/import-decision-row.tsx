import { useMoney } from "@/hooks/use-money";
import type { Money } from "@/lib/currency";
import { FIELD_CLASS } from "@/lib/field-class";
import { OpeningQuestion } from "@/lib/fill-positions";
import {
	ImportAction,
	type ImportDecision,
	ImportKind,
	type ImportPreviewRow,
} from "@/lib/import-batch";
import { recordNet } from "@/lib/import-record";
import type { CsvRow } from "@/lib/import-values";
import { ImportExecutionFacts } from "./import-execution-facts";
import { ImportRiskEffect } from "./import-risk-effect";
import { ImportRowEditor } from "./import-row-editor";

function rowDecision(row: ImportPreviewRow, value: string): ImportDecision {
	if (value.startsWith("correct:")) {
		const targetId = Number(value.slice(8));
		const candidate = row.candidates.find((item) => item.id === targetId);
		return {
			rowNumber: row.rowNumber,
			action: ImportAction.Correct,
			targetId,
			expectedRevision: candidate?.revision,
		};
	}
	return { rowNumber: row.rowNumber, action: value as ImportAction };
}
function decisionValue(
	decision: ImportDecision | undefined,
	row: ImportPreviewRow,
): string {
	if (decision?.action === ImportAction.Correct)
		return `correct:${decision.targetId}`;
	return decision?.action ?? row.action;
}
function DecisionSelect({
	row,
	value,
	isSelectable,
	disabled,
	onDecision,
}: {
	row: ImportPreviewRow;
	value: string;
	isSelectable: boolean;
	disabled: boolean;
	onDecision: (value: ImportDecision) => void;
}) {
	const { exactMoney } = useMoney();
	return (
		<select
			aria-label={`Decision for record ${row.rowNumber}`}
			className={`max-w-full ${FIELD_CLASS}`}
			value={value}
			disabled={disabled}
			onChange={(event) => onDecision(rowDecision(row, event.target.value))}
		>
			<option value={row.action}>{row.action}</option>
			{isSelectable && row.record && (
				<option value={ImportAction.Insert}>
					{row.question === OpeningQuestion.IsShort
						? "It is a short: add it"
						: "Insert as a distinct execution"}
				</option>
			)}
			{row.reason.includes("removed") && (
				<option value={ImportAction.Reimport}>Reimport removed version</option>
			)}
			{row.action !== ImportAction.Duplicate &&
				row.action !== ImportAction.Superseded &&
				row.candidates
					.filter(({ isInBin }) => !isInBin)
					.map((candidate) => (
						<option key={candidate.id} value={`correct:${candidate.id}`}>
							Correct #{candidate.id}:{" "}
							{exactMoney(recordNet(candidate.snapshot))} →{" "}
							{exactMoney(recordNet(row.record))}
						</option>
					))}
			{row.action !== ImportAction.Exclude && (
				<option value={ImportAction.Exclude}>
					{row.question
						? "An older file or a transfer: leave it out"
						: "Explicitly exclude this record"}
				</option>
			)}
		</select>
	);
}

function exnessRowTitle(
	{ rowNumber, record }: ImportPreviewRow,
	{ exactMoney }: Money,
) {
	const name =
		record?.kind === ImportKind.Trades ? record.symbol : "Adjustment";
	return `Record ${rowNumber} · ${name} · ${exactMoney(recordNet(record))}`;
}

/** The title of a row of a file with matched columns. */
function fileRowTitle(
	{ rowNumber, record, source }: ImportPreviewRow,
	currency: string,
	{ formatMoney }: Money,
	isOfFills: boolean,
) {
	// A trade from fills has no row of its own in the file.
	const name = `${isOfFills ? "Record" : "Row"} ${rowNumber}`;
	if (record?.kind !== ImportKind.Trades)
		return isOfFills ? `${name}: ${source.Symbol}` : name;
	const result =
		record.netPnl === null
			? "open"
			: formatMoney(Number(record.netPnl), currency, { signed: true });
	return `${name}: ${record.symbol}, ${result}`;
}

export function ImportDecisionRow({
	row,
	decision,
	pending,
	onDecision,
	onRepair,
	currency,
	columns,
	isOfFills = false,
}: {
	row: ImportPreviewRow;
	/** The matched columns of the file. An Exness file has none. */
	columns?: string[];
	/** JotTrade made the trade from several rows, so no single row can be repaired. */
	isOfFills?: boolean;
	decision: ImportDecision | undefined;
	pending: boolean;
	onDecision: (value: ImportDecision) => void;
	onRepair: (rowNumber: number, source: CsvRow) => void;
	currency: string;
}) {
	const money = useMoney();
	const selectable =
		row.action === ImportAction.Ambiguous ||
		row.action === ImportAction.Error ||
		row.action === ImportAction.Insert;
	return (
		<li className="rounded-lg bg-field p-3">
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div>
					<p className="text-sm font-medium">
						{columns
							? fileRowTitle(row, currency, money, isOfFills)
							: exnessRowTitle(row, money)}
					</p>
					<p className="mt-1 text-xs text-muted-foreground">{row.reason}</p>
				</div>
				{!row.leftOut && (
					<DecisionSelect
						row={row}
						value={decisionValue(decision, row)}
						isSelectable={selectable}
						disabled={pending}
						onDecision={onDecision}
					/>
				)}
			</div>
			{row.candidates.length > 0 && row.record && (
				<details className="mt-2">
					<summary className="cursor-pointer text-xs">
						Compare broker execution facts before choosing a correction
					</summary>
					<p className="my-2 text-xs font-medium">New source record</p>
					<ImportExecutionFacts record={row.record} />
					{row.candidates.map((candidate) => (
						<div key={candidate.id} className="mt-3 border-t pt-2">
							<p className="mb-2 text-xs font-medium">
								Existing record #{candidate.id}
							</p>
							<ImportExecutionFacts record={candidate.snapshot} />
							<ImportRiskEffect
								candidate={candidate}
								incoming={row.record as NonNullable<typeof row.record>}
								currency={currency}
							/>
						</div>
					))}
				</details>
			)}
			{row.hints?.map((hint) => (
				<p key={hint} className="mt-1 text-xs text-warning">
					{hint}
				</p>
			))}
			{row.issues.map((issue) => (
				<p
					key={`${issue.column}-${issue.message}`}
					className="mt-1 text-xs text-warning"
				>
					{issue.column}: {issue.message}
				</p>
			))}
			{selectable && !isOfFills && (
				<ImportRowEditor
					row={row}
					columns={columns}
					pending={pending}
					onRepair={onRepair}
				/>
			)}
		</li>
	);
}
