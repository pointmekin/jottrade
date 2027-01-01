import { useNavigate } from "@tanstack/react-router";
import { Archive, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useRef } from "react";
import { RemoveSampleDialog } from "@/components/sample/remove-sample-dialog";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAccounts } from "@/hooks/use-accounts";
import { useRestoreAccount } from "@/hooks/use-archive-account";
import { CLEARED_TRADE_FILTERS } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";
import type { AccountRecord } from "@/server/portfolioActions";

export function AccountActions({
	account,
	onEdit,
	onArchive,
	onDelete,
}: {
	account: AccountRecord;
	onEdit: () => void;
	onArchive: () => void;
	onDelete: () => void;
}) {
	return (
		<>
			<Button
				variant="ghost"
				size="icon"
				aria-label={`Edit ${account.name}`}
				onClick={onEdit}
			>
				<Pencil className="size-3.5" />
			</Button>
			{account.isSample ? (
				<RemoveSampleDialog
					trigger={
						<Button
							variant="ghost"
							size="icon"
							aria-label={`Remove ${account.name}`}
						>
							<Trash2 className="size-3.5" />
						</Button>
					}
				/>
			) : (
				<MoreActions
					name={account.name}
					onArchive={onArchive}
					onDelete={onDelete}
				/>
			)}
		</>
	);
}

function MoreActions({
	name,
	onArchive,
	onDelete,
}: {
	name: string;
	/** Not for an account that is archived already. */
	onArchive?: () => void;
	onDelete: () => void;
}) {
	const triggerRef = useRef<HTMLButtonElement>(null);
	const afterClose = useRef<(() => void) | null>(null);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					ref={triggerRef}
					variant="ghost"
					size="icon"
					aria-label={`More actions for ${name}`}
				>
					<Ellipsis className="size-4" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				// The dialog opens after the menu gave focus back, so it can give it back too.
				onCloseAutoFocus={() => {
					const open = afterClose.current;
					afterClose.current = null;
					if (!open) return;
					triggerRef.current?.focus();
					open();
				}}
			>
				{onArchive && (
					<DropdownMenuItem
						onSelect={() => {
							afterClose.current = onArchive;
						}}
					>
						<Archive />
						Archive
					</DropdownMenuItem>
				)}
				<DropdownMenuItem
					variant="destructive"
					onSelect={() => {
						afterClose.current = onDelete;
					}}
				>
					<Trash2 />
					Delete
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function ArchivedAccountActions({
	account,
	onDelete,
}: {
	account: AccountRecord;
	onDelete: () => void;
}) {
	const navigate = useNavigate();
	const { setActiveAccount } = useAccounts();
	const { restore, isPending } = useRestoreAccount();
	const open = () => {
		setActiveAccount(account.id);
		// The trades of an archived account are often older than the usual period.
		void navigate({
			to: "/trades",
			search: { ...CLEARED_TRADE_FILTERS, period: PeriodPreset.All },
		});
	};
	return (
		<>
			<Button variant="outline" size="sm" onClick={open}>
				Open<span className="sr-only"> {account.name}</span>
			</Button>
			<Button
				variant="outline"
				size="sm"
				// Not `disabled`, which would drop the focus of a keyboard user.
				aria-disabled={isPending}
				onClick={() => restore(account)}
			>
				Use again<span className="sr-only"> {account.name}</span>
			</Button>
			<MoreActions name={account.name} onDelete={onDelete} />
		</>
	);
}
