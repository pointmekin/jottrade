import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ComponentProps, useState } from "react";
import { toast } from "sonner";
import { useAccounts } from "@/hooks/use-accounts";
import { useCommitImport } from "@/hooks/use-commit-import";
import {
	importFormatsQuery,
	useSaveImportFormat,
} from "@/hooks/use-import-formats";
import { authClient } from "@/lib/auth-client";
import {
	type FileDraft,
	isExnessCsv,
	openDraft,
	openFills,
	openReport,
} from "@/lib/csv-draft";
import type { CsvFormat, SavedFormat } from "@/lib/csv-format";
import { readIbkrFile } from "@/lib/ibkr-file";
import {
	type ImportDecision,
	ImportKind,
	type ImportReceipt,
} from "@/lib/import-batch";
import type { CsvRow } from "@/lib/import-values";
import { readReport } from "@/lib/mt5-report";
import { invalidateImportQueries } from "@/lib/query-keys";
import { isReportFile, readReportFile } from "@/lib/read-report-file";
import { repairImportRow, stageImport } from "@/server/importActions";
import { CsvMatchStep } from "./csv-match-step";
import { FillsStep } from "./fills-step";
import { ImportPreview } from "./import-preview";
import { ImportSourceUpload } from "./import-source-upload";
import { ReportStep } from "./report-step";

type ImportBatchZoneProps = {
	/** The records of a new CSV file. A batch that is already staged knows its own kind. */
	kind?: ImportKind;
	/** A batch that is already staged, for example by a broker sync. */
	initialBatch?: ImportReceipt | null;
	onSuccess?: () => void;
	onCancel?: () => void;
};

type ChosenFile = { file: File; portfolioId: number; currency: string };

async function readTradeReport(file: File, currency: string) {
	const read = readReport(await readReportFile(file));
	const reported = "report" in read ? read.report.currency : null;
	if (reported && reported !== currency)
		throw Error(
			`This report is in ${reported}, and the import is in ${currency}. Choose an account in ${reported}.`,
		);
	return read;
}

function readFills(csv: string, currency: string) {
	const read = readIbkrFile(csv);
	if (read && "fills" in read && !read.fills.currencies.includes(currency))
		throw Error(
			`The fills in this file are in ${read.fills.currencies.join(", ")}, and the import is in ${currency}. Choose an account in one of these currencies.`,
		);
	return read;
}

/** An Exness CSV and a file with adjustments go straight to the preview. Another file has a question first. */
async function openFile(
	kind: ImportKind,
	{ file, portfolioId, currency }: ChosenFile,
	loadSaved: () => Promise<SavedFormat[]>,
) {
	const opened = { portfolioId, currency, fileName: file.name };
	if (isReportFile(file.name)) {
		const read = await readTradeReport(file, currency);
		const saved = await loadSaved();
		if ("report" in read) return openReport(opened, read.report, saved);
		const draft = openDraft({ ...opened, csv: read.csvToMatch }, saved);
		return { ...draft, note: read.note };
	}
	const csv = await file.text();
	if (kind !== ImportKind.Trades || isExnessCsv(csv))
		return stageImport({
			data: {
				portfolioId,
				fileName: file.name,
				csv,
				kind,
				sourceCurrency: currency,
			},
		});
	const read = readFills(csv, currency);
	const saved = await loadSaved();
	if (!read) return openDraft({ ...opened, csv }, saved);
	if ("fills" in read) return openFills(opened, read.fills, saved);
	const draft = openDraft({ ...opened, csv: read.csvToMatch }, saved);
	return { ...draft, note: read.note };
}

function DraftStep(props: ComponentProps<typeof CsvMatchStep>) {
	const { report, fills } = props.draft;
	if (fills) return <FillsStep {...props} fills={fills} />;
	return report ? (
		<ReportStep {...props} report={report} />
	) : (
		<CsvMatchStep {...props} />
	);
}

function ScopedImportBatchZone({
	kind = ImportKind.Trades,
	initialBatch = null,
	onSuccess,
	onCancel,
}: ImportBatchZoneProps) {
	const { accounts } = useAccounts();
	const queryClient = useQueryClient();
	const [batch, setBatch] = useState<ImportReceipt | null>(initialBatch);
	const [draft, setDraft] = useState<FileDraft | null>(null);
	const saveFormat = useSaveImportFormat();
	const updateStage = (receipt: ImportReceipt) => {
		setBatch(receipt);
		invalidateImportQueries(queryClient);
	};
	const stage = useMutation({
		mutationFn: (read: () => Promise<FileDraft | ImportReceipt>) => read(),
		onSuccess: (result) =>
			"records" in result ? setDraft(result) : updateStage(result),
	});
	const readFile = (chosen: ChosenFile) =>
		openFile(kind, chosen, () => queryClient.fetchQuery(importFormatsQuery));
	// The next file can come at once, so it must find this matching.
	const saveMatching = (name: string, format: CsvFormat) =>
		saveFormat.mutateAsync({ name, format }).catch((error: Error) => {
			toast.error(`The matching is not saved. ${error.message}`);
		});
	const stageMatched = async (matched: FileDraft, format: CsvFormat) => {
		const { portfolioId, fileName, csv, currency, headerRow } = matched;
		const name = matched.name.trim() || null;
		const receipt = await stageImport({
			data: {
				portfolioId,
				kind,
				fileName,
				csv,
				sourceCurrency: currency,
				matched: { headerRow, format, name },
			},
		});
		if (name) await saveMatching(name, format);
		return receipt;
	};
	const repair = useMutation({
		mutationFn: repairImportRow,
		onSuccess: updateStage,
	});
	const commit = useCommitImport((receipt) => {
		setBatch({ ...receipt, rows: [], outcomes: [] });
		setDraft(null);
		stage.reset();
		repair.reset();
		onSuccess?.();
	});
	const steps = [stage, repair, commit];
	const pending = steps.some(({ isPending }) => isPending);
	const error = steps.find((step) => step.error)?.error;
	const leave = (step: () => void) => () => {
		for (const { reset } of steps) reset();
		step();
	};
	const apply = (decisions: ImportDecision[]) => {
		if (batch)
			commit.mutate({
				data: { batchId: batch.id, revision: batch.revision, decisions },
			});
	};
	const repairRow = (rowNumber: number, source: CsvRow) => {
		if (batch)
			repair.mutate({
				data: {
					batchId: batch.id,
					revision: batch.revision,
					rowNumber,
					source: Object.fromEntries(
						Object.entries(source).map(([key, value]) => [key, value ?? ""]),
					),
				},
			});
	};
	return (
		<div className="space-y-3">
			{error && (
				<p
					role="alert"
					className="rounded-lg bg-warning-wash p-3 text-sm text-warning"
				>
					{error.message}{" "}
					{batch
						? "Your preview remains available for repair or retry."
						: "Nothing was imported."}
				</p>
			)}
			{batch?.state === "staged" && (
				<ImportPreview
					key={`${batch.id}:${batch.revision}`}
					batch={batch}
					pending={pending}
					onCancel={onCancel ?? leave(() => setBatch(null))}
					onConfirm={apply}
					onRepair={repairRow}
				/>
			)}{" "}
			{batch && batch.state !== "staged" && (
				<div className="rounded-lg bg-field p-3 text-sm">
					Applied {batch.summary.rows} source records.{" "}
					<Link
						to="/settings/data"
						search={{ batch: batch.id }}
						className="underline"
					>
						See each record, or undo the import
					</Link>
				</div>
			)}
			{!batch && draft && (
				<DraftStep
					draft={draft}
					pending={pending}
					onChange={setDraft}
					onBack={leave(() => setDraft(null))}
					onCheck={(format) => stage.mutate(() => stageMatched(draft, format))}
				/>
			)}
			{!batch && !draft && (
				<ImportSourceUpload
					kind={kind}
					pending={pending}
					onStage={(file, portfolioId, currency) =>
						leave(() =>
							stage.mutate(() => readFile({ file, portfolioId, currency })),
						)()
					}
				/>
			)}
			{batch && (
				<p className="text-xs text-muted-foreground">
					Pinned target:{" "}
					{accounts.find((account) => account.id === batch.portfolioId)?.name ??
						`account #${batch.portfolioId}`}
					.
				</p>
			)}
		</div>
	);
}

export function ImportBatchZone(props: ImportBatchZoneProps) {
	const { data: session } = authClient.useSession();
	if (!session?.user.id)
		return <p className="text-sm">Sign in to import into your account.</p>;
	return <ScopedImportBatchZone key={session.user.id} {...props} />;
}
