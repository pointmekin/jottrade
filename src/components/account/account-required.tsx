import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { cn } from "@/lib/utils";
import type { AccountRecord } from "@/server/portfolioActions";

/** Shows what is missing until the active account is known. */
export function AccountRequired({
	children,
	className,
}: {
	children: (account: AccountRecord) => ReactNode;
	/** For the loading and the failed state, on a page without its own padding. */
	className?: string;
}) {
	const { activeAccount, isLoading, isFetching, refetch } = useAccounts();
	if (activeAccount) return children(activeAccount);
	if (isLoading)
		return (
			<div className={cn("space-y-3", className)}>
				<output className="sr-only">Loading accounts</output>
				<Skeleton className="h-4 w-40" />
				<Skeleton className="h-8 w-full max-w-md" />
				<Skeleton className="h-8 w-full max-w-md" />
			</div>
		);
	return (
		<div
			role="alert"
			className={cn("flex flex-wrap items-center gap-3 text-sm", className)}
		>
			Your accounts did not load. Check your connection, then retry.
			<Button
				variant="outline"
				size="sm"
				disabled={isFetching}
				onClick={() => refetch()}
			>
				{isFetching ? "Retrying…" : "Retry"}
			</Button>
		</div>
	);
}
