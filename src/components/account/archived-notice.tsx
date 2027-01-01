import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { useRestoreAccount } from "@/hooks/use-archive-account";
import { cn } from "@/lib/utils";

/** On each page of an archived account that is open to read, also when another tab archived it. */
export function ArchivedNotice({ className }: { className?: string }) {
	const { activeAccount } = useAccounts();
	const { restore, isPending } = useRestoreAccount();
	if (!activeAccount?.archivedAt) return null;
	return (
		<section
			aria-label="Archived account"
			className={cn(
				"flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-2 text-sm text-muted-foreground md:px-7",
				className,
			)}
		>
			This account is archived. It takes no new trades.
			<Button
				variant="outline"
				size="sm"
				// Not `disabled`, which would drop the focus of a keyboard user.
				aria-disabled={isPending}
				onClick={() => restore(activeAccount)}
			>
				Use again
			</Button>
		</section>
	);
}
