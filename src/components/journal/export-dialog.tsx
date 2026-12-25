import { Download, Loader2 } from "lucide-react";
import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import { useExportDownload } from "@/hooks/use-export-download";
import { countedText } from "@/lib/account-group";
import type { AccountScope } from "@/lib/account-scope";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import {
	type JournalSearch,
	toScopeQuery,
	toSelection,
} from "@/lib/journal-search";
import { describePeriod } from "@/lib/period";
import { exportTradesCsv } from "@/server/exportActions";

interface ExportDialogProps {
	search: JournalSearch;
	total: number;
	onClose: () => void;
	returnFocus: RefObject<HTMLElement | null>;
}

export function ExportDialog({
	search,
	total,
	onClose,
	returnFocus,
}: ExportDialogProps) {
	const { activeAccount, group, scopeId } = useAccounts();
	const clock = useDayClock();
	const download = useExportDownload(async (portfolioId: AccountScope) => {
		const filter = toScopeQuery(search, clock, portfolioId);
		const result = await exportTradesCsv({
			data: { ...filter, portfolioId },
		});
		return {
			fileName: result.fileName,
			content: result.csv,
			mimeType: "text/csv;charset=utf-8",
			summary: `Exported ${result.rowCount} ${result.rowCount === 1 ? "trade" : "trades"}`,
		};
	}, onClose);
	const tradeNoun = total === 1 ? "trade" : "trades";
	const downloadLabel =
		total === 0 ? "No trades to export" : `Download ${total} ${tradeNoun}`;
	const periodLabel = describePeriod(toSelection(search), clock);

	return (
		<Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
			<DialogContent
				className="bg-card sm:max-w-md"
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					returnFocus.current?.focus();
				}}
			>
				<DialogHeader>
					<DialogTitle>Export trades to CSV</DialogTitle>
					<DialogDescription>
						The file holds every trade that matches the current filters, not
						only the page you see.
					</DialogDescription>
				</DialogHeader>
				<dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
					<dt className="text-muted-foreground">Trades</dt>
					<dd className="font-medium tabular-nums">{total}</dd>
					<dt className="text-muted-foreground">
						{group ? "Accounts" : "Account"}
					</dt>
					<dd className="min-w-0 break-words">
						{`${group ? countedText(group.accounts) : activeAccount?.name} (${group?.currency ?? activeAccount?.currency ?? DEFAULT_CURRENCY})`}
					</dd>
					<dt className="text-muted-foreground">Period</dt>
					<dd>{periodLabel}</dd>
				</dl>
				<p className="text-xs leading-5 text-muted-foreground">
					Amounts are exact decimals in the account currency. Times are UTC. The
					file opens in Excel and Google Sheets. To keep funding, reviews and
					strategies, download the full archive in Settings.
				</p>
				<DialogFooter>
					<Button variant="ghost" onClick={onClose}>
						Cancel
					</Button>
					<Button
						disabled={
							scopeId === undefined || total === 0 || download.isPending
						}
						onClick={() => scopeId !== undefined && download.mutate(scopeId)}
					>
						{download.isPending ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							<Download className="h-4 w-4" />
						)}
						{downloadLabel}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
