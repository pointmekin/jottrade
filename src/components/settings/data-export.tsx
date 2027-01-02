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
		<div className="space-y-3 rounded-lg bg-card p-4">
			<SectionHeading title="Full archive" />
			<div className="flex flex-wrap items-center justify-between gap-5">
				<p className="max-w-prose text-sm text-muted-foreground">
					Your accounts, trades, funding entries, prop fees and payouts,
					strategies, tags and reviews in one JSON file. Screenshots are links
					only. Deleted trades, the sample account and your sign-in data are not
					in it.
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
