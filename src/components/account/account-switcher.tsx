import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";
import { AccountMenu } from "@/components/account/account-menu";
import {
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccountWarnings } from "@/hooks/use-account-warnings";
import { useAccounts } from "@/hooks/use-accounts";
import { useMoney } from "@/hooks/use-money";
import { ACCOUNT_KIND_LABELS, AccountKind } from "@/lib/account";
import { groupBalance } from "@/lib/account-group";
import { formatBalance } from "@/lib/account-menu";
import { cn } from "@/lib/utils";

/** The account and its balance at the top of the sidebar. */
export function AccountSwitcher() {
	const { accounts, activeAccount, group, isLoading } = useAccounts();
	const money = useMoney();
	const isCollapsed = useSidebar().state === "collapsed";
	const isDemo = activeAccount?.kind === AccountKind.Demo;
	const name = group?.label ?? activeAccount?.name;
	const shown = group
		? { balance: groupBalance(group), currency: group.currency }
		: activeAccount;

	return (
		<SidebarMenu>
			<SidebarMenuItem>
				<AccountMenu
					side={isCollapsed ? "right" : "bottom"}
					trigger={
						<SidebarMenuButton
							tooltip={name ?? "Accounts"}
							className="h-auto min-h-[30px] text-sidebar-accent-foreground pointer-coarse:min-h-11"
						>
							{isCollapsed ? (
								<span className="relative mx-auto text-xs font-medium">
									{(name?.charAt(0) || "A").toUpperCase()}
									<AttentionDot className="absolute -top-0.5 -right-2" />
								</span>
							) : (
								<div className="min-w-0 flex-1">
									<span className="flex items-center gap-1.5">
										<AccountName className="flex-1" />
										<AttentionDot />
										<ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
									</span>
									{isLoading && <Skeleton className="mt-1 h-3.5 w-20" />}
									{shown && (
										<span className="block truncate text-muted-foreground">
											{formatBalance(shown, accounts, money)}
											{isDemo && ` ${ACCOUNT_KIND_LABELS[AccountKind.Demo]}`}
										</span>
									)}
								</div>
							)}
						</SidebarMenuButton>
					}
				/>
			</SidebarMenuItem>
		</SidebarMenu>
	);
}

/** The account under the page title on a phone. */
export function PhoneAccountSwitcher() {
	return (
		<AccountMenu
			trigger={
				<button
					type="button"
					className="-my-2.5 flex min-h-9 max-w-full items-center gap-1.5 rounded-md text-xs text-muted-foreground"
				>
					<AccountName />
					<AttentionDot />
					<ChevronDown className="size-3.5 shrink-0" />
				</button>
			}
		/>
	);
}

function AccountName({ className }: { className?: string }) {
	const { activeAccount, group, isLoading, isError } = useAccounts();
	const name = group?.label ?? activeAccount?.name;
	if (name) return <span className={cn("truncate", className)}>{name}</span>;
	if (isError)
		return (
			<span className={cn("truncate text-warning", className)}>
				Accounts did not load
			</span>
		);
	if (isLoading)
		return (
			<span className={className}>
				<Skeleton className="h-4 w-24" />
				<span className="sr-only">Loading accounts</span>
			</span>
		);
	return <span className={cn("truncate", className)}>No account</span>;
}

function AttentionDot({ className }: Pick<ComponentProps<"i">, "className">) {
	const warnings = useAccountWarnings();
	if (warnings.size === 0) return null;
	return (
		<span
			role="img"
			aria-label="An account needs attention"
			className={cn("size-1.5 shrink-0 rounded-full bg-warning", className)}
		/>
	);
}
