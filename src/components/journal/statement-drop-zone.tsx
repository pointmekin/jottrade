import { FileText, LoaderCircle } from "lucide-react";
import { ErrorCode, useDropzone } from "react-dropzone";
import { cn } from "@/lib/utils";

const MAX_MB = 20;

const REJECTION_MESSAGES: Record<string, string> = {
	[ErrorCode.FileInvalidType]:
		"This file is not a PDF. For a CSV, open “Other ways to import”.",
	[ErrorCode.FileTooLarge]: `This PDF is larger than ${MAX_MB} MB. Download a shorter date range.`,
	[ErrorCode.FileTooSmall]:
		"This file is empty. Download the statement from Exness again.",
	[ErrorCode.TooManyFiles]: "Choose one statement at a time.",
};

export function StatementDropZone({
	isReading,
	isDisabled,
	error,
	onFile,
}: {
	isReading: boolean;
	isDisabled: boolean;
	error: string | undefined;
	onFile: (file: File) => void;
}) {
	const dropzone = useDropzone({
		multiple: false,
		minSize: 1,
		maxSize: MAX_MB * 1024 * 1024,
		accept: { "application/pdf": [".pdf"] },
		disabled: isReading || isDisabled,
		onDropAccepted: ([file]) => onFile(file),
	});
	const rejection = dropzone.fileRejections[0]?.errors[0];
	const problem = rejection
		? (REJECTION_MESSAGES[rejection.code] ?? rejection.message)
		: error;
	return (
		<div className="space-y-2">
			<div
				{...dropzone.getRootProps()}
				className={cn(
					"flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-edge p-5 text-center text-sm outline-none transition-colors duration-150 hover:bg-field focus-visible:ring-2 focus-visible:ring-ring",
					dropzone.isDragActive && "border-foreground bg-field",
				)}
			>
				<input {...dropzone.getInputProps()} aria-label="Statement PDF" />
				<output className="flex items-center gap-2 font-medium">
					{isReading && (
						<LoaderCircle className="size-4 motion-safe:animate-spin" />
					)}
					{!isReading && <FileText className="size-4" strokeWidth={1.5} />}
					{isReading
						? "Reading your statement…"
						: "Drop your statement PDF here, or choose it"}
				</output>
				<p className="mt-1 text-xs text-muted-foreground">
					You see what it adds before anything is saved.
				</p>
			</div>
			{problem && (
				<p
					role="alert"
					className="rounded-lg bg-warning-wash p-3 text-sm text-warning"
				>
					{problem}
				</p>
			)}
		</div>
	);
}
