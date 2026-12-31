import { useId, useState } from "react";
import { ErrorCode, useDropzone } from "react-dropzone";
import { Input } from "@/components/ui/input";
import { useAccounts } from "@/hooks/use-accounts";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { ImportKind } from "@/lib/import-batch";
import { IMPORT_TOO_LARGE, MAX_IMPORT_BYTES } from "@/lib/import-source";

const FILE_TEXT = {
	[ImportKind.Trades]: {
		accept: {
			"text/csv": [".csv"],
			"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [
				".xlsx",
			],
			"text/html": [".html", ".htm"],
		},
		label: "CSV file or MetaTrader 5 report",
		drop: "Drop one CSV or MetaTrader 5 report, or click to choose",
		wrongType:
			"JotTrade cannot read this type of file. Choose a .csv file, or a MetaTrader 5 report as .xlsx or .html.",
	},
	[ImportKind.Adjustments]: {
		accept: { "text/csv": [".csv"] },
		label: "CSV file",
		drop: "Drop one CSV or click to choose",
		wrongType: "This file is not a CSV. Choose a .csv file.",
	},
};
const REJECTION_MESSAGES: Record<string, string> = {
	[ErrorCode.FileTooLarge]: IMPORT_TOO_LARGE,
	[ErrorCode.FileTooSmall]: "This file is empty. Export it again.",
	[ErrorCode.TooManyFiles]: "Upload one file at a time.",
};

function zoneText(
	pending: boolean,
	hasAccount: boolean,
	waitingFile: File | null,
	drop: string,
) {
	if (pending) return "Reading source…";
	if (!hasAccount) return "Choose an account before you upload a file.";
	if (waitingFile)
		return `${waitingFile.name} is selected. To continue, check the confirmation above.`;
	return drop;
}

export function ImportSourceUpload({
	kind,
	pending,
	onStage,
}: {
	kind: ImportKind;
	pending: boolean;
	onStage: (file: File, portfolioId: number, currency: string) => void;
}) {
	const text = FILE_TEXT[kind];
	const sourceId = useId();
	const { activeAccount } = useAccounts();
	const [sourceCurrency, setSourceCurrency] = useState("");
	const [confirmation, setConfirmation] = useState<string | null>(null);
	const [waitingFile, setWaitingFile] = useState<File | null>(null);
	const currency =
		sourceCurrency || activeAccount?.currency || DEFAULT_CURRENCY;
	const confirmationScope = `${activeAccount?.id}:${currency}`;
	const confirmed = confirmation === confirmationScope;
	const stageOrWait = (file: File | null, isConfirmed: boolean) => {
		const isReady = file && activeAccount && isConfirmed;
		setWaitingFile(isReady ? null : file);
		if (isReady) onStage(file, activeAccount.id, currency);
	};
	const dropzone = useDropzone({
		multiple: false,
		minSize: 1,
		maxSize: MAX_IMPORT_BYTES,
		accept: text.accept,
		disabled: pending || !activeAccount,
		onDrop: ([file]) => stageOrWait(file ?? null, confirmed),
	});
	const rejection = dropzone.fileRejections[0]?.errors[0];

	return (
		<>
			<p className="text-sm">
				Target: {activeAccount?.name ?? "Choose an account"} ·{" "}
				{activeAccount?.currency}
			</p>
			<label htmlFor={sourceId} className="block text-xs">
				Source money currency
				<Input
					id={sourceId}
					aria-label="Source money currency"
					value={currency}
					maxLength={3}
					onChange={(event) => {
						setSourceCurrency(event.target.value.toUpperCase());
						setConfirmation(null);
					}}
				/>
			</label>
			<label className="flex items-start gap-2 text-sm">
				<input
					type="checkbox"
					checked={confirmed}
					onChange={(event) => {
						const isChecked = event.target.checked;
						setConfirmation(isChecked ? confirmationScope : null);
						stageOrWait(waitingFile, isChecked);
					}}
				/>
				I confirm that source amounts use this currency and this is the intended
				trading account. No FX conversion is applied.
			</label>
			<div
				{...dropzone.getRootProps()}
				className="cursor-pointer rounded-lg border border-dashed border-edge p-8 transition-colors duration-150 hover:bg-field text-center"
			>
				<input {...dropzone.getInputProps()} aria-label={text.label} />
				<output className="block break-words">
					{zoneText(pending, Boolean(activeAccount), waitingFile, text.drop)}
				</output>
				<p className="mt-1 text-xs text-muted-foreground">
					Up to 5 MB and 5000 records. Broker exports may be capped at 1000
					records.
				</p>
			</div>
			{rejection && (
				<p role="alert" className="text-sm text-warning">
					{rejection.code === ErrorCode.FileInvalidType
						? text.wrongType
						: (REJECTION_MESSAGES[rejection.code] ?? rejection.message)}
				</p>
			)}
		</>
	);
}
