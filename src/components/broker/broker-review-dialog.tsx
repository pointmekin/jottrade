import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ImportBatchZone } from "@/components/journal/import-batch-zone";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import type { BrokerReviewBatch } from "@/lib/broker-connection";
import { QueryKey } from "@/lib/query-keys";
import { getImportBatch } from "@/server/importActions";

/** Reviews one batch at a time. The next one opens from the same button. */
export function BrokerReviewDialog({
	reviews,
}: {
	reviews: BrokerReviewBatch[];
}) {
	const [batchId, setBatchId] = useState<string | null>(null);
	const next = reviews[0];
	return (
		<Dialog
			open={batchId !== null}
			onOpenChange={(open) => setBatchId(open && next ? next.id : null)}
		>
			{next && (
				<DialogTrigger asChild>
					<Button
						variant="link"
						size="sm"
						className="h-auto px-0 pointer-coarse:h-auto pointer-coarse:px-0"
					>
						Review
					</Button>
				</DialogTrigger>
			)}
			<DialogContent className="max-h-[85vh] overflow-y-auto bg-card sm:max-w-3xl">
				<DialogHeader>
					<DialogTitle>Review synced records</DialogTitle>
					<DialogDescription>
						These synced records look like ones you already have, or JotTrade
						could not read them. Decide each one, so nothing counts twice.
					</DialogDescription>
				</DialogHeader>
				{batchId && (
					<ReviewBatch batchId={batchId} onClose={() => setBatchId(null)} />
				)}
			</DialogContent>
		</Dialog>
	);
}

function ReviewBatch({
	batchId,
	onClose,
}: {
	batchId: string;
	onClose: () => void;
}) {
	const batch = useQuery({
		queryKey: [QueryKey.ImportBatch, "broker-review", batchId],
		queryFn: () => getImportBatch({ data: { batchId } }),
		// The dialog edits a copy, so a refetch must not replace it.
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
	});
	if (batch.isError)
		return (
			<p role="alert" className="text-sm text-warning">
				{batch.error.message}
			</p>
		);
	if (!batch.data) return <p className="text-sm">Loading records…</p>;
	return (
		<ImportBatchZone
			kind={batch.data.kind}
			initialBatch={batch.data}
			onSuccess={onClose}
			onCancel={onClose}
		/>
	);
}
