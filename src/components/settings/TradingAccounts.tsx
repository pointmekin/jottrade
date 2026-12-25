import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { AccountFormDialog } from "@/components/account/account-form-dialog";
import { AccountKindBadge } from "@/components/account/account-kind-badge";
import { AccountsPending } from "@/components/account/account-required";
import { DeleteAccountDialog } from "@/components/account/delete-account-dialog";
import { AccountEntriesPanel } from "@/components/journal/AccountEntriesPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAccounts } from "@/hooks/use-accounts";
import { AccountEntriesView } from "@/lib/account-entry";
import { formatBalance } from "@/lib/account-menu";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";
import type { AccountRecord } from "@/server/portfolioActions";
import { OnboardingGuide } from "./onboarding-guide";
import { SettingsSection } from "./settings-section";

const VIEW_LABELS: Record<AccountEntriesView, string> = {
	[AccountEntriesView.Funding]: "Deposits and withdrawals",
	[AccountEntriesView.Adjustments]: "Adjustments",
};

/** Without an account, the entries of the active one are open. With "All accounts" the trader chooses one. */
type OpenEntries = { accountId?: number; view: AccountEntriesView };

export function TradingAccounts({
	openEntries,
	onOpenEntriesChange,
}: {
	openEntries?: OpenEntries;
	onOpenEntriesChange: (next?: OpenEntries) => void;
}) {
	const { accounts, activeAccount } = useAccounts();
	const [formOpen, setFormOpen] = useState(false);
	const [editing, setEditing] = useState<AccountRecord | null>(null);
	const [deleting, setDeleting] = useState<AccountRecord | null>(null);
	const openId = openEntries && (openEntries.accountId ?? activeAccount?.id);

	return (
		<SettingsSection
			title="Accounts"
			detail="Each account keeps its own trades, money and rules."
			actions={
				<Button
					variant="outline"
					onClick={() => {
						setEditing(null);
						setFormOpen(true);
					}}
				>
					<Plus />
					Add account
				</Button>
			}
		>
			<OnboardingGuide />
			{accounts.length === 0 ? (
				<AccountsPending />
			) : (
				<>
					{openEntries && openId === undefined && (
						<p className="mb-4 text-sm text-muted-foreground">
							Deposits, withdrawals and adjustments belong to one account. Open
							them under the account that you want.
						</p>
					)}
					<ul className="space-y-6">
						{accounts.map((account) => (
							<AccountItem
								key={account.id}
								account={account}
								balance={formatBalance(account, accounts)}
								isActive={account.id === activeAccount?.id}
								view={account.id === openId ? openEntries?.view : undefined}
								onViewChange={(view) =>
									onOpenEntriesChange(view && { accountId: account.id, view })
								}
								onEdit={() => {
									setEditing(account);
									setFormOpen(true);
								}}
								onDelete={() => setDeleting(account)}
							/>
						))}
					</ul>
				</>
			)}
			<AccountFormDialog
				open={formOpen}
				onOpenChange={setFormOpen}
				account={editing}
			/>
			<DeleteAccountDialog
				account={deleting}
				onOpenChange={(next) => {
					if (!next) setDeleting(null);
				}}
			/>
		</SettingsSection>
	);
}

function AccountItem({
	account,
	balance,
	isActive,
	view,
	onViewChange,
	onEdit,
	onDelete,
}: {
	account: AccountRecord;
	balance: string;
	isActive: boolean;
	view?: AccountEntriesView;
	onViewChange: (view?: AccountEntriesView) => void;
	onEdit: () => void;
	onDelete: () => void;
}) {
	const itemRef = useRef<HTMLLIElement>(null);
	const entriesId = useId();
	const isOpenAtFirst = useRef(view !== undefined);

	// A link can open an account that is far down the list. The router scrolls to the top after it renders a page, so wait for the next frame.
	useEffect(() => {
		if (!isOpenAtFirst.current) return;
		const frame = requestAnimationFrame(() =>
			itemRef.current?.scrollIntoView({ block: "nearest" }),
		);
		return () => cancelAnimationFrame(frame);
	}, []);

	return (
		<li ref={itemRef} className="scroll-mt-16">
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<h3 className="truncate font-medium">{account.name}</h3>
						<AccountKindBadge kind={account.kind} />
						{account.isDefault && <Badge variant="secondary">Default</Badge>}
						{isActive && <Badge variant="secondary">Active</Badge>}
					</div>
					{account.description && (
						<p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
							{account.description}
						</p>
					)}
					<p className="mt-0.5 text-xs text-muted-foreground">
						{plural(account.tradeCount, "trade")} in {account.currency}
					</p>
				</div>
				<div className="flex shrink-0 items-center gap-1">
					<span className="mr-1">{balance}</span>
					<Button
						variant="ghost"
						size="icon"
						aria-label={`Edit ${account.name}`}
						onClick={onEdit}
					>
						<Pencil className="size-3.5" />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						aria-label={`Delete ${account.name}`}
						onClick={onDelete}
					>
						<Trash2 className="size-3.5" />
					</Button>
				</div>
			</div>
			<Button
				variant="ghost"
				className="-ml-2.5 pointer-coarse:-ml-3.5"
				aria-expanded={view !== undefined}
				aria-controls={view && entriesId}
				onClick={() =>
					onViewChange(view ? undefined : AccountEntriesView.Funding)
				}
			>
				Deposits, withdrawals and adjustments
				<span className="sr-only"> of {account.name}</span>
				<ChevronDown
					className={cn(
						"size-3.5 transition-transform motion-reduce:transition-none",
						view && "rotate-180",
					)}
				/>
			</Button>
			{view && (
				<div id={entriesId} className="mt-2 space-y-4 pb-4">
					<SegmentedControl
						label={`Entries of ${account.name}`}
						options={VIEW_LABELS}
						value={view}
						onChange={onViewChange}
						className="w-full max-w-sm"
					/>
					<AccountEntriesPanel mode={view} account={account} />
				</div>
			)}
		</li>
	);
}
