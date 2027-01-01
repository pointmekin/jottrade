import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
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
import { useAccounts } from "@/hooks/use-accounts";
import { useArchiveAccount } from "@/hooks/use-archive-account";
import { nextDefault, openTradesText } from "@/lib/account-archive";
import { BROKER_INFO } from "@/lib/broker";
import { QueryKey } from "@/lib/query-keys";
import { getBrokerConnections } from "@/server/brokerActions";
import { getOpenPositions } from "@/server/homeActions";
import type { AccountRecord } from "@/server/portfolioActions";

type ArchiveAccountDialogProps = {
	account: AccountRecord | null;
	onClose: () => void;
};

export function ArchiveAccountDialog({
	account,
	onClose,
}: ArchiveAccountDialogProps) {
	const { accountsInUse } = useAccounts();
	const mutation = useArchiveAccount();
	// The text stays while the dialog fades out.
	const [shown, setShown] = useState(account);
	if (account && account !== shown) setShown(account);
	// The dialog has no AlertDialogTrigger, so Radix cannot return focus on close.
	const openerRef = useRef<HTMLElement | null>(null);
	const effects = useArchiveEffects(shown, account !== null);
	const close = () => {
		if (mutation.isPending) return;
		mutation.reset();
		onClose();
	};
	const isLast =
		shown !== null && nextDefault(accountsInUse, shown.id) === undefined;

	return (
		<AlertDialog
			open={account !== null}
			onOpenChange={(isOpen) => !isOpen && close()}
		>
			<AlertDialogContent
				className="border-border bg-popover text-popover-foreground"
				onOpenAutoFocus={() => {
					openerRef.current = document.activeElement as HTMLElement | null;
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					const opener = openerRef.current;
					// The button goes away with the account that moved to the archive.
					if (opener?.isConnected) opener.focus();
					else document.querySelector("h1")?.focus();
				}}
			>
				<AlertDialogHeader>
					<AlertDialogTitle className="break-words">
						{isLast
							? `${shown?.name} is the only account that you use`
							: `Archive ${shown?.name}?`}
					</AlertDialogTitle>
					<AlertDialogDescription>
						{isLast
							? "JotTrade needs one account for new trades. Add another account first, or use an archived one again. Then you can archive this one."
							: "It leaves the account menu, “All accounts”, Log trade and imports. Its trades, reviews and rules stay, and you can use it again at any time."}
					</AlertDialogDescription>
				</AlertDialogHeader>
				{shown && !isLast && (
					<ArchiveEffects account={shown} effects={effects} />
				)}
				{mutation.isError && (
					<p role="alert" className="text-sm text-warning">
						{mutation.error.message}
					</p>
				)}
				<AlertDialogFooter>
					<AlertDialogCancel disabled={mutation.isPending}>
						{isLast ? "Close" : "Cancel"}
					</AlertDialogCancel>
					{!isLast && (
						<AlertDialogAction
							disabled={
								!effects.isSuccess || effects.isFetching || mutation.isPending
							}
							onClick={(event) => {
								event.preventDefault();
								if (account) mutation.archive(account, { onSuccess: onClose });
							}}
						>
							{mutation.isPending ? "Archiving…" : "Archive"}
						</AlertDialogAction>
					)}
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

/** One read for each time the dialog opens: another device can open a trade or connect a broker. */
const useArchiveEffects = (shown: AccountRecord | null, isOpen: boolean) =>
	useQuery({
		queryKey: [QueryKey.ArchiveEffects, shown?.id],
		queryFn: async () => {
			const [openTrades, connections] = await Promise.all([
				getOpenPositions({ data: { portfolioId: shown?.id ?? 0 } }),
				getBrokerConnections(),
			]);
			return {
				openTrades,
				connection: connections.find(
					({ portfolioId }) => portfolioId === shown?.id,
				),
			};
		},
		enabled: isOpen,
		staleTime: 0,
		// It would disable "Archive" under the focus of a keyboard user.
		refetchOnWindowFocus: false,
	});

/** What changes for this account only: its open trades, its sync and the default account. */
function ArchiveEffects({
	account,
	effects: { data, isError, refetch },
}: {
	account: AccountRecord;
	effects: ReturnType<typeof useArchiveEffects>;
}) {
	const { accountsInUse } = useAccounts();
	const broker = data?.connection && BROKER_INFO[data.connection.broker];
	const next = account.isDefault && nextDefault(accountsInUse, account.id);
	return (
		<div className="space-y-2 text-sm">
			{isError && (
				<div role="alert" className="flex flex-wrap items-center gap-3">
					The open trades and the broker sync did not load.
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						Try again
					</Button>
				</div>
			)}
			{!data && !isError && (
				<output className="block text-muted-foreground">
					Looking for open trades and a broker sync…
				</output>
			)}
			{data && data.openTrades.length > 0 && (
				<p className="break-words">{openTradesText(data.openTrades)}</p>
			)}
			{broker && (
				<p>
					{`The sync with ${broker.name} stops. ${broker.name} keeps only the last ${broker.history} of history, so a longer pause can leave a gap.`}
				</p>
			)}
			{next && (
				<p className="break-words">{`${next.name} becomes your default account.`}</p>
			)}
		</div>
	);
}
