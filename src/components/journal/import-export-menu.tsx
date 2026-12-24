import { Link } from "@tanstack/react-router";
import { ArrowDownUp } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AccountEntriesView } from "@/lib/account-entry";
import type { JournalSearch } from "@/lib/journal-search";
import { ExportDialog } from "./export-dialog";
import { ImportDialog } from "./import-dialog";

const FileDialog = { Import: "import", Export: "export" } as const;
type FileDialog = (typeof FileDialog)[keyof typeof FileDialog];

export function ImportExportMenu({
	search,
	total,
}: {
	search: JournalSearch;
	/** Undefined until the list is loaded. */
	total?: number;
}) {
	const trigger = useRef<HTMLButtonElement>(null);
	const [dialog, setDialog] = useState<FileDialog>();
	const dialogProps = {
		onClose: () => setDialog(undefined),
		returnFocus: trigger,
	};
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						ref={trigger}
						variant="ghost"
						size="icon"
						aria-label="Import and export"
					>
						<ArrowDownUp strokeWidth={1.5} />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuItem onSelect={() => setDialog(FileDialog.Import)}>
						Import CSV
					</DropdownMenuItem>
					<DropdownMenuItem
						disabled={total === undefined}
						onSelect={() => setDialog(FileDialog.Export)}
					>
						Export these trades
					</DropdownMenuItem>
					<DropdownMenuSeparator />
					<DropdownMenuItem asChild>
						<Link
							to="/settings/accounts"
							search={{ entries: AccountEntriesView.Funding }}
						>
							Deposits and adjustments
						</Link>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			{dialog === FileDialog.Import && <ImportDialog {...dialogProps} />}
			{dialog === FileDialog.Export && (
				<ExportDialog search={search} total={total ?? 0} {...dialogProps} />
			)}
		</>
	);
}
