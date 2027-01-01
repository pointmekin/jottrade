import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccounts } from "@/hooks/use-accounts";
import { usePropEntries } from "@/hooks/use-prop-entries";
import { authClient } from "@/lib/auth-client";
import {
	invalidateAccountEntryQueries,
	invalidateTradeQueries,
	QueryKey,
} from "@/lib/query-keys";
import { clearAccountReviewDrafts } from "@/lib/review-draft";
import { plural } from "@/lib/risk-rule-format";
import { clearAccountTradeDraft } from "@/lib/trade-draft";
import { type AccountRecord, deleteAccount } from "@/server/portfolioActions";

interface DeleteAccountDialogProps {
	account: AccountRecord | null;
	onOpenChange: (open: boolean) => void;
	/** Opens the dialog to archive the account. Without it, the account cannot go to the archive. */
	onArchiveInstead?: () => void;
}

export function DeleteAccountDialog({
	account,
	onOpenChange,
	onArchiveInstead,
}: DeleteAccountDialogProps) {
	const queryClient = useQueryClient();
	const { data: session } = authClient.useSession();
	const { activeAccount, clearActiveAccount } = useAccounts();
	const [confirmText, setConfirmText] = useState("");
	const confirmId = useId();
	// The dialog has no AlertDialogTrigger, so Radix cannot return focus on close.
	const openerRef = useRef<HTMLElement | null>(null);
	const confirmRef = useRef<HTMLInputElement>(null);

	const propEntries = usePropEntries();
	const propCount = propEntries.data?.filter(
		({ portfolioId }) => portfolioId === account?.id,
	).length;
	const propText =
		propCount === undefined
			? "its entries"
			: `its ${plural(propCount, "entry", "entries")}`;

	const open = account !== null;
	const canDelete = account !== null && confirmText.trim() === account.name;

	const deleteMutation = useMutation({
		mutationFn: () => {
			if (!account) {
				return Promise.reject(new Error("No account selected."));
			}
			return deleteAccount({
				data: { id: account.id, confirmName: confirmText.trim() },
			});
		},
		onSuccess: () => {
			if (account && session?.user.id) {
				clearAccountReviewDrafts(session.user.id, account.id);
				clearAccountTradeDraft(session.user.id, account.id);
			}
			if (account && activeAccount?.id === account.id) clearActiveAccount();
			invalidateTradeQueries(queryClient);
			invalidateAccountEntryQueries(queryClient);
			queryClient.invalidateQueries({ queryKey: [QueryKey.PropEntries] });
			toast.success(`Deleted ${account?.name}`);
			setConfirmText("");
			onOpenChange(false);
		},
	});

	const handleOpenChange = (next: boolean) => {
		if (deleteMutation.isPending) return;
		if (!next) {
			deleteMutation.reset();
			setConfirmText("");
		}
		onOpenChange(next);
	};

	const errorMessage =
		deleteMutation.error instanceof Error
			? deleteMutation.error.message
			: "The account could not be deleted. Please try again.";

	return (
		<AlertDialog open={open} onOpenChange={handleOpenChange}>
			<AlertDialogContent
				className="border-border bg-popover text-popover-foreground"
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					openerRef.current = document.activeElement as HTMLElement | null;
					confirmRef.current?.focus();
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					openerRef.current?.focus();
				}}
			>
				<AlertDialogHeader>
					<AlertDialogTitle>Delete {account?.name}?</AlertDialogTitle>
					<AlertDialogDescription>
						This permanently deletes the account, its{" "}
						{account?.tradeCount === 1
							? "1 trade"
							: `${account?.tradeCount ?? 0} trades`}
						, all of its reviews, deposits, withdrawals, and adjustments. Its
						trades in “Deleted trades”
						{propCount !== 0 && ` and ${propText} in “Fees and payouts”`} go
						too. This cannot be undone.
					</AlertDialogDescription>
				</AlertDialogHeader>

				{onArchiveInstead && (
					<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-card px-3 py-2.5 text-sm">
						<p className="min-w-0 flex-1 basis-56">
							{
								"You can archive it instead. It leaves your menu and totals, and keeps its trades and reviews."
							}
						</p>
						<Button
							variant="outline"
							disabled={deleteMutation.isPending}
							onClick={() => {
								handleOpenChange(false);
								onArchiveInstead();
							}}
						>
							Archive instead
						</Button>
					</div>
				)}

				<div className="space-y-1.5">
					<Label htmlFor={confirmId} className="text-xs text-muted-foreground">
						Type <span className="text-foreground">{account?.name}</span> to
						confirm
					</Label>
					<Input
						ref={confirmRef}
						id={confirmId}
						value={confirmText}
						onChange={(event) => setConfirmText(event.target.value)}
						placeholder={account?.name}
						autoComplete="off"
					/>
				</div>

				{deleteMutation.isError && (
					<p role="alert" className="text-sm text-warning">
						{errorMessage}
					</p>
				)}

				<AlertDialogFooter>
					<AlertDialogCancel disabled={deleteMutation.isPending}>
						Cancel
					</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						disabled={!canDelete || deleteMutation.isPending}
						onClick={(event) => {
							event.preventDefault();
							deleteMutation.mutate();
						}}
					>
						{deleteMutation.isPending ? "Deleting…" : "Delete permanently"}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
