import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";
import { AccountRequired } from "@/components/account/account-required";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import type { ImportReceipt } from "@/lib/import-batch";
import { QueryKey } from "@/lib/query-keys";
import { plural } from "@/lib/risk-rule-format";
import { getImportHistory } from "@/server/importActions";
import type { AccountRecord } from "@/server/portfolioActions";
import { ImportBatchDetail } from "./import-batch-detail";

const PAGE_SIZE = 50;
const STATE_LABELS: Record<string, string> = {
	staged: "Not applied yet",
	applied: "Applied",
	"partially-undone": "Partly undone",
	undone: "Undone",
};

/** The imports of the active account, or the records of one import. */
export function ImportHistory({
	batchId,
	onBatchChange,
}: {
	batchId?: string;
	onBatchChange: (batchId?: string) => void;
}) {
	return (
		<div className="space-y-3 rounded-lg bg-card p-4">
			<SectionHeading title="Import history" />
			{batchId && (
				<ImportBatchDetail
					key={batchId}
					batchId={batchId}
					onClose={() => onBatchChange(undefined)}
				/>
			)}
			{/* The list stays mounted, so "Back to history" returns to the same page of it. */}
			<div hidden={Boolean(batchId)} className="space-y-3">
				<AccountRequired reason="An import belongs to one account.">
					{(account) => (
						<AccountImportHistory
							key={account.id}
							account={account}
							onSelect={onBatchChange}
						/>
					)}
				</AccountRequired>
			</div>
		</div>
	);
}

function AccountImportHistory({
	account,
	onSelect,
}: {
	account: AccountRecord;
	onSelect: (batchId: string) => void;
}) {
	const { data: session } = authClient.useSession();
	const [cursors, setCursors] = useState<
		({ createdAt: string; id: string } | undefined)[]
	>([undefined]);
	const cursor = cursors.at(-1);
	const query = useQuery({
		queryKey: [QueryKey.ImportBatches, session?.user.id, account.id, cursor],
		queryFn: () =>
			getImportHistory({ data: { portfolioId: account.id, cursor } }),
		enabled: Boolean(session?.user.id),
	});
	const hasNewer = cursors.length > 1;
	const hasOlder = (query.data?.length ?? 0) >= PAGE_SIZE;
	const showOlder = () => {
		const last = query.data?.at(-1);
		if (last)
			setCursors((values) => [
				...values,
				{ createdAt: new Date(last.createdAt).toISOString(), id: last.id },
			]);
	};
	return (
		<>
			{query.data && query.data.length > 0 && (
				<p className="max-w-prose text-muted-foreground">
					Open an import to see its records or to undo it. One from before this
					history has no undo: import its file again to match the records.
				</p>
			)}
			{query.isPending && (
				<div className="space-y-2">
					<output className="sr-only">Loading history…</output>
					<Skeleton className="h-10 w-full" />
					<Skeleton className="h-10 w-full" />
				</div>
			)}
			{query.error && (
				<div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
					{query.error.message}
					<Button variant="outline" size="sm" onClick={() => query.refetch()}>
						Retry
					</Button>
				</div>
			)}
			{query.data?.length === 0 && (
				<p>No imports in {account.name} yet. Import a CSV file from Trades.</p>
			)}
			<ul>
				{query.data?.map((item) => (
					<ImportItem
						key={item.id}
						item={item}
						onSelect={() => onSelect(item.id)}
					/>
				))}
			</ul>
			{(hasNewer || hasOlder) && (
				<div className="flex gap-2">
					<Button
						variant="outline"
						disabled={!hasNewer || query.isPending}
						onClick={() => setCursors((values) => values.slice(0, -1))}
					>
						Newer imports
					</Button>
					<Button
						variant="outline"
						disabled={query.isPending || !hasOlder}
						onClick={showOlder}
					>
						Older imports
					</Button>
				</div>
			)}
		</>
	);
}

function ImportItem({
	item,
	onSelect,
}: {
	item: Pick<
		ImportReceipt,
		"fileName" | "kind" | "state" | "createdAt" | "summary"
	>;
	onSelect: () => void;
}) {
	return (
		<li className="flex items-center justify-between gap-3 py-2">
			<div className="min-w-0">
				<p className="truncate">{item.fileName}</p>
				<p className="text-xs text-muted-foreground">
					{STATE_LABELS[item.state] ?? item.state},{" "}
					{plural(item.summary.rows, "record")} of {item.kind},{" "}
					{format(new Date(item.createdAt), "dd MMM yyyy, HH:mm")}
				</p>
			</div>
			<Button variant="outline" size="sm" onClick={onSelect}>
				Details and undo
			</Button>
		</li>
	);
}
