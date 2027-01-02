import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { cn } from "@/lib/utils";
import { RemoveSampleDialog } from "./remove-sample-dialog";

/** On each page of the sample account, so nobody takes its numbers for their own. */
export function SampleNotice({ className }: { className?: string }) {
	const { activeAccount } = useAccounts();
	if (!activeAccount?.isSample) return null;
	return (
		<section
			aria-label="Sample account"
			className={cn(
				"flex flex-wrap items-center gap-x-3 px-4 pb-2 pointer-coarse:pt-1 pointer-coarse:pb-1 text-sm text-muted-foreground md:px-7",
				className,
			)}
		>
			These are sample trades.
			<RemoveSampleDialog
				trigger={
					<Button variant="destructive-outline" size="sm">
						Remove
					</Button>
				}
			/>
		</section>
	);
}

/** Takes the place of the import and of the broker connection, which would mix real trades with the sample. */
export function NoImportInSample() {
	return (
		<p className="max-w-prose text-sm text-muted-foreground">
			To import trades or connect a broker, open one of your own accounts.
		</p>
	);
}
