import { Link } from "@tanstack/react-router";
import { Check, LogOut, Plus, RotateCw, Settings, User } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { AccountFormDialog } from "@/components/account/account-form-dialog";
import { SignOutDialog } from "@/components/sign-out-dialog";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccountWarnings } from "@/hooks/use-account-warnings";
import { useAccounts } from "@/hooks/use-accounts";
import { useMoney } from "@/hooks/use-money";
import { useSignOut } from "@/hooks/use-sign-out";
import { AccountKind, accountNote } from "@/lib/account";
import {
	accountGroup,
	groupBalance,
	groupCurrencies,
	LeftOutReason,
} from "@/lib/account-group";
import { formatBalance } from "@/lib/account-menu";
import { authClient } from "@/lib/auth-client";
import { useHiddenAmountsStore } from "@/lib/hidden-amounts-store";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";

const ITEM_CLASS = "min-h-[30px] max-md:min-h-10 pointer-coarse:min-h-11";
const SKELETON_KEYS = ["account-1", "account-2", "account-3"];

/** Every account in use with its balance, then the pages that belong to the user. */
export function AccountMenu({
	trigger,
	side = "bottom",
}: {
	trigger: ReactNode;
	side?: "bottom" | "right";
}) {
	const { data: session } = authClient.useSession();
	const { accounts, isError } = useAccounts();
	const signOut = useSignOut();
	const { isHidden, setIsHidden } = useHiddenAmountsStore();
	const [isFormOpen, setIsFormOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const afterClose = useRef<(() => void) | null>(null);

	return (
		<>
			{/* An alert inside the button would drop out of the name of the button. */}
			{isError && accounts.length === 0 && (
				<p role="alert" className="sr-only">
					Accounts did not load
				</p>
			)}
			<DropdownMenu>
				<DropdownMenuTrigger asChild ref={triggerRef}>
					{trigger}
				</DropdownMenuTrigger>
				<DropdownMenuContent
					side={side}
					align="start"
					collisionPadding={8}
					className="flex w-72 max-w-[calc(100vw-1rem)] flex-col p-0 motion-reduce:animate-none!"
					// A dialog opens after the menu gave focus back, so the dialog can give it back too.
					onCloseAutoFocus={() => {
						const open = afterClose.current;
						afterClose.current = null;
						if (!open) return;
						triggerRef.current?.focus();
						open();
					}}
				>
					<AccountList />
					<div className="shrink-0 border-t border-border p-1">
						<DropdownMenuItem
							className={ITEM_CLASS}
							onSelect={() => {
								afterClose.current = () => setIsFormOpen(true);
							}}
						>
							<Plus /> New account
						</DropdownMenuItem>
						<DropdownMenuCheckboxItem
							className={ITEM_CLASS}
							checked={isHidden}
							onCheckedChange={setIsHidden}
							// The menu stays open, so the trader sees the balances change.
							onSelect={(event) => event.preventDefault()}
						>
							Hide amounts
						</DropdownMenuCheckboxItem>
						<DropdownMenuItem asChild className={ITEM_CLASS}>
							<Link to="/settings">
								<Settings /> Settings
							</Link>
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem asChild className={ITEM_CLASS}>
							<Link to="/settings/security">
								<User /> Profile
								<span className="ml-auto min-w-0 truncate pl-3 text-xs text-muted-foreground">
									{session?.user.email}
								</span>
							</Link>
						</DropdownMenuItem>
						<DropdownMenuItem
							className={ITEM_CLASS}
							onSelect={() => {
								afterClose.current = signOut.requestSignOut;
							}}
						>
							<LogOut /> Sign out
						</DropdownMenuItem>
					</div>
				</DropdownMenuContent>
			</DropdownMenu>
			<AccountFormDialog open={isFormOpen} onOpenChange={setIsFormOpen} />
			<SignOutDialog {...signOut} />
		</>
	);
}

/** One row for each currency with two accounts or more, because JotTrade never adds two currencies. */
function AllAccounts() {
	const { accounts, group, withDemo, showAllAccounts, setWithDemo } =
		useAccounts();
	const money = useMoney();
	const groups = groupCurrencies(accounts).map((currency) =>
		accountGroup(accounts, currency, withDemo),
	);
	if (groups.length === 0) return null;
	const hasDemo = accounts.some(
		({ kind, isSample, archivedAt, currency }) =>
			kind === AccountKind.Demo &&
			archivedAt === null &&
			!isSample &&
			groups.some((item) => item.currency === currency),
	);
	return (
		<>
			{groups.map((item) => {
				const isActive = item.currency === group?.currency;
				return (
					<DropdownMenuItem
						key={item.currency}
						aria-current={isActive || undefined}
						className={cn(ITEM_CLASS, isActive && "bg-accent")}
						onSelect={() => showAllAccounts(item.currency)}
					>
						<Check
							className={cn(
								"size-3.5",
								isActive ? "text-foreground" : "invisible",
							)}
						/>
						<span className="min-w-0 flex-1">
							<span className={cn("block", isActive && "font-medium")}>
								{item.label}
							</span>
							<span className="block text-xs text-muted-foreground">
								{plural(item.accounts.length, "account")}
								{item.leftOut.some(
									({ reason }) => reason === LeftOutReason.Demo,
								) && ", without demo"}
							</span>
						</span>
						<span className="shrink-0 text-muted-foreground">
							{formatBalance(
								{ balance: groupBalance(item), currency: item.currency },
								accounts,
								money,
							)}
						</span>
					</DropdownMenuItem>
				);
			})}
			{hasDemo && (
				<DropdownMenuCheckboxItem
					className={ITEM_CLASS}
					checked={withDemo}
					onCheckedChange={(checked) => setWithDemo(checked)}
					// The menu stays open, so the trader sees the new balance.
					onSelect={(event) => event.preventDefault()}
				>
					Include demo accounts
				</DropdownMenuCheckboxItem>
			)}
			<DropdownMenuSeparator />
		</>
	);
}

function AccountList() {
	const {
		accounts,
		accountsInUse,
		activeAccount,
		setActiveAccount,
		isLoading,
		isError,
		isFetching,
		refetch,
	} = useAccounts();
	const warnings = useAccountWarnings();
	const money = useMoney();
	const listRef = useRef<HTMLDivElement>(null);
	const hasFailed = isError && accounts.length === 0;
	const isEmpty = !isLoading && !isError && accounts.length === 0;

	// The Retry item goes away when the accounts load, so focus moves to the menu, which reads the arrow keys.
	const retry = async () => {
		const result = await refetch();
		if (result.isSuccess)
			listRef.current?.closest<HTMLElement>('[role="menu"]')?.focus();
	};

	return (
		<div
			ref={listRef}
			className="min-h-24 overflow-y-auto overscroll-contain p-1"
		>
			<output className="sr-only">
				{isFetching && accounts.length === 0 && "Loading accounts"}
				{!isFetching && accounts.length > 0 && "Accounts loaded"}
				{!isFetching && hasFailed && "Accounts did not load"}
			</output>
			{isLoading &&
				SKELETON_KEYS.map((key) => (
					<div key={key} className="flex justify-between px-2 py-2">
						<Skeleton className="h-4 w-28" />
						<Skeleton className="h-4 w-20" />
					</div>
				))}
			{hasFailed && (
				<>
					<p role="alert" className="px-2 py-1.5 text-sm">
						Your accounts did not load. Check your connection, then retry.
					</p>
					<DropdownMenuItem
						className={ITEM_CLASS}
						onSelect={(event) => {
							event.preventDefault();
							if (!isFetching) void retry();
						}}
					>
						<RotateCw
							className={cn(isFetching && "motion-safe:animate-spin")}
						/>
						{isFetching ? "Retrying…" : "Retry"}
					</DropdownMenuItem>
				</>
			)}
			{isEmpty && (
				<p className="px-2 py-1.5 text-sm text-muted-foreground">
					No accounts yet. Add one to start logging trades.
				</p>
			)}
			<AllAccounts />
			{accountsInUse.map((account) => {
				const isActive = account.id === activeAccount?.id;
				const warning = warnings.get(account.id);
				const note = accountNote(account);
				return (
					<DropdownMenuItem
						key={account.id}
						aria-current={isActive || undefined}
						className={cn(ITEM_CLASS, isActive && "bg-accent")}
						onSelect={() => setActiveAccount(account.id)}
					>
						<Check
							className={cn(
								"size-3.5",
								isActive ? "text-foreground" : "invisible",
							)}
						/>
						<span className="min-w-0 flex-1">
							<span
								className={cn(
									"line-clamp-2 break-words",
									isActive && "font-medium",
								)}
							>
								{account.name}
							</span>
							{note && (
								<span className="block text-xs text-muted-foreground">
									{note}
								</span>
							)}
							{warning && (
								<span className="block text-xs text-warning">{warning}</span>
							)}
						</span>
						<span className="shrink-0 text-muted-foreground">
							{formatBalance(account, accounts, money)}
						</span>
					</DropdownMenuItem>
				);
			})}
		</div>
	);
}
