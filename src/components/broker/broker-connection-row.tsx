import {
	ChevronDown,
	Ellipsis,
	KeyRound,
	RefreshCw,
	Unlink,
} from "lucide-react";
import { useId, useState } from "react";
import { AccountKindBadge } from "@/components/account/account-kind-badge";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSyncBroker } from "@/hooks/use-broker";
import { AccountKind } from "@/lib/account";
import { BROKER_INFO } from "@/lib/broker";
import {
	BrokerConnectionStatus,
	type BrokerConnectionView,
	needsDecision,
	reviewRows,
} from "@/lib/broker-connection";
import { formatEntryDate } from "@/lib/journal-format";
import { deviceClock } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import { BrokerConnectionDetails } from "./broker-connection-details";
import { BrokerReviewDialog } from "./broker-review-dialog";
import { DisconnectBrokerDialog } from "./disconnect-broker-dialog";
import { UpdateKeyDialog } from "./update-key-dialog";

export const BROKER_ROW =
	"grid items-center gap-x-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_9rem]";

/** One line for each connection. What needs the trader stays in view; the rest opens below. */
export function BrokerConnectionRow({
	connection,
}: {
	connection: BrokerConnectionView;
}) {
	const {
		account,
		broker,
		externalAccountId,
		isArchived,
		lastError,
		portfolioName,
	} = connection;
	const [isOpen, setIsOpen] = useState(false);
	const detailsId = useId();
	const undecided = reviewRows(connection);
	return (
		<li>
			<div className={cn(BROKER_ROW, "min-h-10 max-md:grid-cols-[1fr_auto]")}>
				<p className="truncate max-md:col-start-1">
					<span className="font-medium">{BROKER_INFO[broker].name}</span>{" "}
					<span className="text-muted-foreground">{externalAccountId}</span>
				</p>
				<div className="flex min-w-0 items-center gap-2 max-md:col-start-1">
					<span className="truncate">
						<span className="text-muted-foreground md:sr-only">Goes to </span>
						{portfolioName}
					</span>
					{account?.isDemo && <AccountKindBadge kind={AccountKind.Demo} />}
				</div>
				<ConnectionState connection={connection} />
				<ConnectionActions connection={connection} />
			</div>
			{lastError && !isArchived && (
				<p role="alert" className="py-1 text-sm">
					{lastError}
				</p>
			)}
			{undecided > 0 && !isArchived && (
				<div className="flex flex-wrap items-center gap-2 py-1 text-sm">
					<span>{needsDecision(undecided)}.</span>
					<BrokerReviewDialog reviews={connection.reviews} />
				</div>
			)}
			<Button
				variant="ghost"
				className="-ml-2.5 pointer-coarse:-ml-3.5"
				aria-expanded={isOpen}
				aria-controls={isOpen ? detailsId : undefined}
				onClick={() => setIsOpen(!isOpen)}
			>
				Balance check and recent syncs
				<span className="sr-only"> of {portfolioName}</span>
				<ChevronDown
					className={cn(
						"size-3.5 transition-transform motion-reduce:transition-none",
						isOpen && "rotate-180",
					)}
				/>
			</Button>
			{isOpen && (
				<div id={detailsId} className="pt-1 pb-4">
					<BrokerConnectionDetails connection={connection} />
				</div>
			)}
		</li>
	);
}

function stateOf(connection: BrokerConnectionView): {
	label: string;
	needsAttention: boolean;
} {
	const { status, lastError, balanceDifference, lastSyncedAt, isArchived } =
		connection;
	if (isArchived)
		return { label: "No sync, account archived", needsAttention: false };
	if (status === BrokerConnectionStatus.KeyRejected)
		return { label: "Needs a new key", needsAttention: true };
	if (lastError) return { label: "Last sync failed", needsAttention: true };
	if (Number(balanceDifference ?? 0) !== 0)
		return { label: "Balance does not match", needsAttention: true };
	return {
		label: lastSyncedAt
			? `Synced ${formatEntryDate(lastSyncedAt, deviceClock().timeZone)}`
			: "Not synced yet",
		needsAttention: false,
	};
}

function ConnectionState({ connection }: { connection: BrokerConnectionView }) {
	const { label, needsAttention } = stateOf(connection);
	return (
		<p
			className={cn(
				"flex items-center gap-2 max-md:col-start-1",
				needsAttention && "text-warning",
			)}
		>
			{needsAttention && (
				<span aria-hidden className="size-1.5 rounded-full bg-warning" />
			)}
			{label}
		</p>
	);
}

function ConnectionActions({
	connection,
}: {
	connection: BrokerConnectionView;
}) {
	const sync = useSyncBroker();
	const [dialog, setDialog] = useState<"key" | "disconnect" | null>(null);
	const close = (open: boolean) => {
		if (!open) setDialog(null);
	};
	const isKeyRejected =
		connection.status === BrokerConnectionStatus.KeyRejected;
	const syncNow = () => sync.mutate(connection.id);
	return (
		<div className="flex shrink-0 items-center justify-end gap-1 max-md:col-start-2 max-md:row-span-3 max-md:row-start-1 max-md:self-start">
			{!connection.isArchived && isKeyRejected && (
				<Button variant="outline" onClick={() => setDialog("key")}>
					Replace key
				</Button>
			)}
			{!connection.isArchived && !isKeyRejected && (
				<Button variant="outline" disabled={sync.isPending} onClick={syncNow}>
					{sync.isPending ? "Syncing…" : "Sync now"}
				</Button>
			)}
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						aria-label={`More actions for ${connection.portfolioName}`}
					>
						<Ellipsis />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					{!connection.isArchived && isKeyRejected && (
						<DropdownMenuItem disabled={sync.isPending} onSelect={syncNow}>
							<RefreshCw />
							Sync now
						</DropdownMenuItem>
					)}
					{!connection.isArchived && !isKeyRejected && (
						<DropdownMenuItem onSelect={() => setDialog("key")}>
							<KeyRound />
							Replace key
						</DropdownMenuItem>
					)}
					<DropdownMenuItem
						variant="destructive"
						onSelect={() => setDialog("disconnect")}
					>
						<Unlink />
						Disconnect
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<UpdateKeyDialog
				connection={connection}
				open={dialog === "key"}
				onOpenChange={close}
			/>
			<DisconnectBrokerDialog
				connection={connection}
				open={dialog === "disconnect"}
				onOpenChange={close}
			/>
		</div>
	);
}
