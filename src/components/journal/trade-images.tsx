import { Upload } from "lucide-react";
import { useId, useState } from "react";
import { ErrorCode, type FileRejection, useDropzone } from "react-dropzone";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { useServerSetup } from "@/hooks/use-server-setup";
import { newId } from "@/lib/new-id";
import type { Trade } from "@/lib/trade";
import { cn } from "@/lib/utils";
import { getSignedUploadUrl, saveTradeImage } from "@/server/imageActions";
import { TradeScreenshot } from "./trade-screenshot";

const MAX_IMAGES = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = { "image/*": [".jpg", ".jpeg", ".png", ".webp", ".gif"] };

const UploadStatus = { Uploading: "uploading", Failed: "failed" } as const;
type UploadStatus = (typeof UploadStatus)[keyof typeof UploadStatus];

type PendingUpload = {
	uploadId: string;
	file: File;
	status: UploadStatus;
	error?: string;
};

type ImageContentType = Parameters<
	typeof getSignedUploadUrl
>[0]["data"]["contentType"];

async function uploadImage(tradeId: number, { uploadId, file }: PendingUpload) {
	const { signedUrl, publicUrl } = await getSignedUploadUrl({
		data: { tradeId, uploadId, contentType: file.type as ImageContentType },
	});
	const response = await fetch(signedUrl, {
		method: "PUT",
		body: file,
		headers: { "Content-Type": file.type },
	});
	if (!response.ok) throw new Error(`Upload failed: ${response.status}`);
	await saveTradeImage({ data: { tradeId, url: publicUrl } });
}

function useImageUploads(tradeId: number, onChange: () => void) {
	const [pending, setPending] = useState<PendingUpload[]>([]);
	const update = (uploadId: string, change: Partial<PendingUpload>) =>
		setPending((list) =>
			list.map((item) =>
				item.uploadId === uploadId ? { ...item, ...change } : item,
			),
		);
	const remove = (uploadId: string) =>
		setPending((list) => list.filter((item) => item.uploadId !== uploadId));
	// A retry keeps the upload id, so it replaces the same object and the save is idempotent.
	const run = async (upload: PendingUpload) => {
		update(upload.uploadId, {
			status: UploadStatus.Uploading,
			error: undefined,
		});
		try {
			await uploadImage(tradeId, upload);
			remove(upload.uploadId);
			onChange();
		} catch (cause) {
			update(upload.uploadId, {
				status: UploadStatus.Failed,
				error: cause instanceof Error ? cause.message : "Upload failed",
			});
		}
	};
	const add = async (files: File[]) => {
		const uploads = files.map((file) => ({
			uploadId: newId(),
			file,
			status: UploadStatus.Uploading,
		}));
		setPending((list) => [...list, ...uploads]);
		// One at a time: each save appends to the stored list, so parallel saves would drop images.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		for (const upload of uploads) await run(upload);
	};
	return { pending, add, retry: run, remove };
}

function rejectionText(code: string | undefined) {
	if (code === ErrorCode.FileTooLarge) return "it is larger than 10 MB";
	if (code === ErrorCode.TooManyFiles)
		return `you can add ${MAX_IMAGES} files at a time`;
	return "it is not a JPEG, PNG, WebP or GIF image";
}

function dropzoneLabel(isUploading: boolean, isDragActive: boolean) {
	if (isUploading) return "Uploading…";
	if (isDragActive) return "Drop images here";
	return "Drop a chart here, or choose a file";
}

function PendingUploadRow({
	upload,
	onRetry,
	onRemove,
}: {
	upload: PendingUpload;
	onRetry: () => void;
	onRemove: () => void;
}) {
	const name = upload.file.name;
	if (upload.status === UploadStatus.Uploading) {
		return (
			<li className="flex min-h-11 items-center gap-3 rounded-md bg-field px-3 py-2 text-sm">
				<span className="min-w-0 flex-1 truncate">{name}</span>
				<output className="text-muted-foreground">Uploading</output>
			</li>
		);
	}
	return (
		<li className="flex flex-wrap items-center gap-2 rounded-md bg-field px-3 py-2 text-sm">
			<div className="min-w-0 flex-1">
				<p className="truncate">{name}</p>
				<p role="alert" className="text-xs text-warning">
					Failed: {upload.error}
				</p>
			</div>
			<Button
				type="button"
				variant="outline"
				size="sm"
				aria-label={`Retry ${name}`}
				onClick={onRetry}
			>
				Retry
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				aria-label={`Remove ${name}`}
				onClick={onRemove}
			>
				Remove
			</Button>
		</li>
	);
}

export function TradeImages({
	trade,
	onChange,
}: {
	trade: Trade;
	onChange: () => void;
}) {
	const limitsId = useId();
	const canUpload = useServerSetup()?.screenshots !== false;
	const uploads = useImageUploads(trade.id, onChange);
	const [rejected, setRejected] = useState<FileRejection[]>([]);
	const { getRootProps, getInputProps, isDragActive } = useDropzone({
		onDrop: (accepted, refused) => {
			setRejected(refused);
			void uploads.add(accepted);
		},
		accept: IMAGE_TYPES,
		maxSize: MAX_IMAGE_BYTES,
		maxFiles: MAX_IMAGES,
	});
	const screenshots = trade.screenshots ?? [];
	const isUploading = uploads.pending.some(
		(upload) => upload.status === UploadStatus.Uploading,
	);

	return (
		<Panel title="Screenshots" className="space-y-3">
			{canUpload ? (
				<div
					{...getRootProps({
						role: "button",
						"aria-describedby": limitsId,
					})}
					className={cn(
						"cursor-pointer rounded-md border border-dashed border-edge px-4 py-4 text-center transition-colors",
						isDragActive ? "border-ring bg-pressed" : "hover:bg-pressed",
					)}
				>
					<input {...getInputProps()} aria-label="Screenshot files" />
					<Upload className="mx-auto mb-2 h-5 w-5 text-muted-foreground" />
					<p className="text-sm font-medium">
						{dropzoneLabel(isUploading, isDragActive)}
					</p>
					<p id={limitsId} className="mt-1 text-xs text-muted-foreground">
						JPEG, PNG, WebP or GIF. Up to 10 files, 10 MB each.
					</p>
				</div>
			) : (
				<p className="text-sm text-muted-foreground">
					This server has no storage for screenshots, so you cannot add one.
				</p>
			)}
			{rejected.length > 0 && (
				<div role="alert" className="text-sm text-warning">
					{rejected.map(({ file, errors }) => (
						<p
							key={file.name}
						>{`${file.name} was not added: ${rejectionText(errors[0]?.code)}.`}</p>
					))}
				</div>
			)}
			{uploads.pending.length > 0 && (
				<ul className="grid grid-cols-1 gap-2">
					{uploads.pending.map((upload) => (
						<PendingUploadRow
							key={upload.uploadId}
							upload={upload}
							onRetry={() => uploads.retry(upload)}
							onRemove={() => uploads.remove(upload.uploadId)}
						/>
					))}
				</ul>
			)}
			{screenshots.length > 0 && (
				<ul className="grid grid-cols-2 gap-2">
					{screenshots.map((url, index) => (
						<TradeScreenshot
							key={url}
							tradeId={trade.id}
							url={url}
							name={`Screenshot ${index + 1}`}
							onDeleted={onChange}
						/>
					))}
				</ul>
			)}
		</Panel>
	);
}
