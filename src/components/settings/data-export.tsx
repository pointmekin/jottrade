import { Download, Loader2 } from "lucide-react";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";
import { useExportDownload } from "@/hooks/use-export-download";
import { exportArchive } from "@/server/exportActions";

export function DataExport() {
	const download = useExportDownload(async () => {
		const result = await exportArchive();
		const { accounts, trades, cashFlows } = result.counts;
		return {
			fileName: result.fileName,
			content: result.json,
			mimeType: "application/json;charset=utf-8",
			summary: `Archived ${accounts} accounts, ${trades} trades, ${cashFlows} funding entries`,
		};
	});

	return (
		<div className="space-y-3 pt-4">
			<SectionHeading title="Full archive" />
			<div className="flex flex-wrap items-center justify-between gap-5">
				<p className="max-w-prose text-sm text-muted-foreground">
					One JSON file with all your accounts, trades, funding entries, prop
					fees and payouts, strategies, tags and reviews. Screenshots are listed
					by link and are not included. Deleted trades are not in it: restore
					one first to keep it. The sample account is not in it, because its
					trades are invented. It holds no password or sign-in data.
				</p>
				<Button
					variant="outline"
					disabled={download.isPending}
					onClick={() => download.mutate()}
				>
					{download.isPending ? (
						<Loader2 className="h-4 w-4 animate-spin" />
					) : (
						<Download className="h-4 w-4" />
					)}
					Download archive
				</Button>
			</div>
		</div>
	);
}
