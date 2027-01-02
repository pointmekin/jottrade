import { ChevronDown, Plus } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { AccountFormDialog } from "@/components/account/account-form-dialog";
import { AccountKindBadge } from "@/components/account/account-kind-badge";
import { AccountsPending } from "@/components/account/account-required";
import { ArchiveAccountDialog } from "@/components/account/archive-account-dialog";
import { DeleteAccountDialog } from "@/components/account/delete-account-dialog";
import { ChallengeOffer } from "@/components/challenge/challenge-offer";
import { AccountEntriesPanel } from "@/components/journal/AccountEntriesPanel";
import { AllPropTotals, PropEntries } from "@/components/prop/prop-entries";
import { OpenSampleButton } from "@/components/sample/open-sample-button";
import { SectionHeading } from "@/components/section-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAccounts } from "@/hooks/use-accounts";
import { useMoney } from "@/hooks/use-money";
import { nextDefault } from "@/lib/account-archive";
import { AccountEntriesView } from "@/lib/account-entry";
import { formatBalance } from "@/lib/account-menu";
import { isPropAccount, PROP_ENTRIES_VIEW } from "@/lib/prop-entry";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";
import type { AccountRecord } from "@/server/portfolioActions";
import { AccountActions, ArchivedAccountActions } from "./account-actions";
import { OnboardingGuide } from "./onboarding-guide";
import { SettingsSection } from "./settings-section";

const VIEW_LABELS: Record<AccountEntriesView, string> = {
	[AccountEntriesView.Funding]: "Deposits and withdrawals",
	[AccountEntriesView.Adjustments]: "Adjustments",
};

type OpenView = AccountEntriesView | typeof PROP_ENTRIES_VIEW;

/** Without an account, the entries of the active one are open. With "All accounts" the trader chooses one. */
type OpenEntries = { accountId?: number; view: OpenView };

export function TradingAccounts({
	openEntries,
	onOpenEntriesChange,
}: {
	openEntries?: OpenEntries;
	onOpenEntriesChange: (next?: OpenEntries) => void;
}) {
	const { accounts, accountsInUse, activeAccount } = useAccounts();
	const money = useMoney();
	const [formOpen, setFormOpen] = useState(false);
	const [editing, setEditing] = useState<AccountRecord | null>(null);
	const [deleting, setDeleting] = useState<AccountRecord | null>(null);
	const [archiving, setArchiving] = useState<AccountRecord | null>(null);
	const archived = accounts.filter(({ archivedAt }) => archivedAt);
	const openId = openEntries && (openEntries.accountId ?? activeAccount?.id);

	const itemOf = (account: AccountRecord) => ({
		account,
		balance: formatBalance(account, accounts, money),
		view: account.id === openId ? openEntries?.view : undefined,
		onViewChange: (view?: OpenView) =>
			onOpenEntriesChange(view && { accountId: account.id, view }),
	});
	const canArchiveInstead =
		deleting !== null &&
		deleting.archivedAt === null &&
		nextDefault(accountsInUse, deleting.id) !== undefined;

	return (
		<SettingsSection
			title="Accounts"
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
					<ul className={ACCOUNT_LIST}>
						{accountsInUse.map((account) => (
							<AccountItem
								key={account.id}
								{...itemOf(account)}
								actions={
									<AccountActions
										account={account}
										onEdit={() => {
											setEditing(account);
											setFormOpen(true);
										}}
										onArchive={() => setArchiving(account)}
										onDelete={() => setDeleting(account)}
									/>
								}
							/>
						))}
					</ul>
					{archived.length > 0 && (
						<section aria-label="Archived accounts" className="space-y-3 pt-2">
							<div>
								<SectionHeading title="Archived" />
								<p className="mt-1 max-w-prose text-sm text-muted-foreground">
									{
										"These accounts take no new trades, and “All accounts” does not count them."
									}
								</p>
							</div>
							<ul className={ACCOUNT_LIST}>
								{archived.map((account) => (
									<AccountItem
										key={account.id}
										{...itemOf(account)}
										actions={
											<ArchivedAccountActions
												account={account}
												onDelete={() => setDeleting(account)}
											/>
										}
									/>
								))}
							</ul>
						</section>
					)}
					<AllPropTotals />
					<ChallengeOffer />
					{!activeAccount?.isSample && <SampleOffer />}
				</>
			)}
			<AccountFormDialog
				open={formOpen}
				onOpenChange={setFormOpen}
				account={editing}
			/>
			<ArchiveAccountDialog
				account={archiving}
				onClose={() => setArchiving(null)}
			/>
			<DeleteAccountDialog
				account={deleting}
				onArchiveInstead={
					canArchiveInstead
						? () => {
								setDeleting(null);
								setArchiving(deleting);
							}
						: undefined
				}
				onOpenChange={(next) => {
					if (!next) setDeleting(null);
				}}
			/>
		</SettingsSection>
	);
}

const ACCOUNT_LIST = "divide-y divide-border rounded-lg bg-card px-4";

function SampleOffer() {
	return (
		<div className="space-y-2 rounded-lg bg-card p-4">
			<SectionHeading title="Sample account" />
			<div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
				<p className="min-w-0 flex-1 basis-72 text-sm text-muted-foreground">
					See JotTrade with two months of invented trades. They never count in
					your other accounts, and you can remove them.
				</p>
				<OpenSampleButton />
			</div>
		</div>
	);
}

/** One quiet line that opens the entries of an account below it. */
function EntriesLine({
	label,
	accountName,
	isOpen,
	onOpenChange,
	children,
}: {
	label: string;
	accountName: string;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	children: ReactNode;
}) {
	const entriesId = useId();
	return (
		<>
			<Button
				variant="ghost"
				className="-ml-2.5 flex pointer-coarse:-ml-3.5"
				aria-expanded={isOpen}
				aria-controls={isOpen ? entriesId : undefined}
				onClick={() => onOpenChange(!isOpen)}
			>
				{label}
				<span className="sr-only"> of {accountName}</span>
				<ChevronDown
					className={cn(
						"size-3.5 transition-transform motion-reduce:transition-none",
						isOpen && "rotate-180",
					)}
				/>
			</Button>
			{isOpen && (
				<div id={entriesId} className="mt-2 space-y-4 pb-4">
					{children}
				</div>
			)}
		</>
	);
}

function AccountItem({
	account,
	balance,
	view,
	onViewChange,
	actions,
}: {
	account: AccountRecord;
	balance: string;
	view?: OpenView;
	onViewChange: (view?: OpenView) => void;
	actions: ReactNode;
}) {
	const itemRef = useRef<HTMLLIElement>(null);
	const isOpenAtFirst = useRef(view !== undefined);
	const entriesView = view === PROP_ENTRIES_VIEW ? undefined : view;

	// A link can open an account that is far down the list. The router scrolls to the top after it renders a page, so wait for the next frame.
	useEffect(() => {
		if (!isOpenAtFirst.current) return;
		const frame = requestAnimationFrame(() =>
			itemRef.current?.scrollIntoView({ block: "nearest" }),
		);
		return () => cancelAnimationFrame(frame);
	}, []);

	return (
		<li ref={itemRef} className="scroll-mt-16 py-4 pb-2">
			<div
				className={cn(
					"flex items-start justify-between gap-3",
					// "Open" and "Use again" leave no room for the name on a phone.
					account.archivedAt && "max-sm:flex-col max-sm:gap-2",
				)}
			>
				<div className="min-w-0 max-sm:max-w-full">
					<div className="flex flex-wrap items-center gap-2">
						<h3 className="truncate font-medium">{account.name}</h3>
						<AccountKindBadge kind={account.kind} isSample={account.isSample} />
						{account.isDefault && <Badge variant="secondary">Default</Badge>}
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
					{actions}
				</div>
			</div>
			<EntriesLine
				label="Deposits, withdrawals and adjustments"
				accountName={account.name}
				isOpen={entriesView !== undefined}
				onOpenChange={(isOpen) =>
					onViewChange(isOpen ? AccountEntriesView.Funding : undefined)
				}
			>
				{entriesView && (
					<>
						<SegmentedControl
							label={`Entries of ${account.name}`}
							options={VIEW_LABELS}
							value={entriesView}
							onChange={onViewChange}
							className="w-full max-w-sm"
						/>
						<AccountEntriesPanel mode={entriesView} account={account} />
					</>
				)}
			</EntriesLine>
			{isPropAccount(account) && (
				<EntriesLine
					label="Fees and payouts"
					accountName={account.name}
					isOpen={view === PROP_ENTRIES_VIEW}
					onOpenChange={(isOpen) =>
						onViewChange(isOpen ? PROP_ENTRIES_VIEW : undefined)
					}
				>
					<PropEntries account={account} />
				</EntriesLine>
			)}
		</li>
	);
}
