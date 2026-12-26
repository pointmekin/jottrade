import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { authClient } from "@/lib/auth-client";
import {
	invalidateAccountEntryQueries,
	invalidateTradeQueries,
	QueryKey,
} from "@/lib/query-keys";
import {
	getImportBatch,
	getImportUndoPreview,
	undoImportBatch,
} from "@/server/importActions";
import { ImportBatchReceipt } from "./import-batch-receipt";

export function ImportBatchDetail({
	batchId,
	onClose,
}: {
	batchId: string;
	onClose: () => void;
}) {
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	const [showUndo, setShowUndo] = useState(false);
	const details = useQuery({
		queryKey: [QueryKey.ImportBatch, userId, batchId],
		queryFn: () => getImportBatch({ data: { batchId } }),
		enabled: Boolean(userId),
	});
	const batch = details.data;
	const accountName = useAccounts().accounts.find(
		(account) => account.id === batch?.portfolioId,
	)?.name;
	return (
		<div className="space-y-3">
			<Button size="sm" variant="outline" onClick={onClose}>
				Back to history
			</Button>
			{details.error && (
				<p role="alert" className="text-sm text-warning">
					{details.error.message}
				</p>
			)}
			{details.isPending && <p className="text-sm">Loading batch records…</p>}
			{accountName && (
				<p className="text-muted-foreground">Imported into {accountName}</p>
			)}
			{batch && <ImportBatchReceipt batch={batch} />}
			{batch && ["applied", "partially-undone"].includes(batch.state) && (
				<Button variant="outline" onClick={() => setShowUndo(true)}>
					Preview selected batch undo
				</Button>
			)}
			{batch && showUndo && (
				<ImportBatchUndo
					batchId={batchId}
					revision={batch.revision}
					onClose={() => setShowUndo(false)}
				/>
			)}
		</div>
	);
}

function ImportBatchUndo({
	batchId,
	revision,
	onClose,
}: {
	batchId: string;
	revision: number;
	onClose: () => void;
}) {
	const { data: session } = authClient.useSession();
	const queryClient = useQueryClient();
	const preview = useQuery({
		queryKey: [QueryKey.ImportUndo, session?.user.id, batchId, revision],
		queryFn: () => getImportUndoPreview({ data: { batchId } }),
	});
	const undo = useMutation({
		mutationFn: () => undoImportBatch({ data: { batchId } }),
		onSuccess: () => {
			invalidateTradeQueries(queryClient);
			invalidateAccountEntryQueries(queryClient);
			onClose();
		},
	});
	const error = preview.error ?? undo.error;
	return (
		<div className="space-y-2 rounded-lg bg-field p-3">
			<p className="text-sm">
				Undo checks the latest state again when confirmed. Edited records and
				all persisted review references are protected.
			</p>
			{error && (
				<p role="alert" className="text-sm text-warning">
					{error.message}
				</p>
			)}
			{preview.isPending && <p className="text-xs">Checking records…</p>}
			{preview.data?.map((row) => (
				<p key={row.outcome.rowNumber} className="text-xs">
					Record {row.outcome.rowNumber}: {row.reason ?? "Eligible to undo"}
				</p>
			))}
			<Button
				disabled={preview.isPending || Boolean(preview.error) || undo.isPending}
				onClick={() => undo.mutate()}
			>
				{undo.isPending ? "Undoing…" : "Undo eligible records in this batch"}
			</Button>
			<Button variant="outline" disabled={undo.isPending} onClick={onClose}>
				Cancel
			</Button>
		</div>
	);
}
