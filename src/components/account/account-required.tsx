import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { cn } from "@/lib/utils";
import type { AccountRecord } from "@/server/portfolioActions";
import { AccountChoices } from "./account-choices";

/** Loading, or a failure with Retry, until the accounts are there. */
export function AccountsPending({ className }: { className?: string }) {
	const { isLoading, isFetching, refetch } = useAccounts();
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

/**
 * Shows what is missing until the active account is known. "All accounts" is
 * not one account, so the page asks for one and goes on with it.
 */
export function AccountRequired({
	children,
	className,
	reason,
}: {
	children: (account: AccountRecord) => ReactNode;
	/** For the other states, on a page without its own padding. */
	className?: string;
	/** Why one account is needed: "Rules belong to one account." */
	reason: string;
}) {
	const { activeAccount, group, setActiveAccount } = useAccounts();
	const choose = (account: AccountRecord) => {
		setActiveAccount(account.id);
		// The chosen button goes away, so the focus moves to the title of the page.
		requestAnimationFrame(() => document.querySelector("h1")?.focus());
	};
	if (activeAccount) return children(activeAccount);
	if (!group) return <AccountsPending className={className} />;
	return (
		<section aria-label="Choose an account" className={className}>
			<h2 className="text-base font-medium">Which account?</h2>
			<p className="mt-1 mb-2 max-w-prose text-sm text-muted-foreground">
				{reason} The page opens with the account that you choose.
			</p>
			<AccountChoices label="Accounts" onChoose={choose} />
		</section>
	);
}
