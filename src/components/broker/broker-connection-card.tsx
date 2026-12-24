import { Ellipsis, KeyRound, RefreshCw, Unlink } from "lucide-react";
import { useState } from "react";
import { AccountKindBadge } from "@/components/account/account-kind-badge";
import { Badge, type BadgeProps } from "@/components/ui/badge";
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
	type BrokerAccountSnapshot,
	BrokerConnectionStatus,
	type BrokerConnectionView,
	needsDecision,
	reviewRows,
} from "@/lib/broker-connection";
import { formatMoney } from "@/lib/currency";
import { formatEntryDate } from "@/lib/journal-format";
import { cn } from "@/lib/utils";
import { BalanceCheck } from "./balance-check";
import { BrokerReviewDialog } from "./broker-review-dialog";
import { DisconnectBrokerDialog } from "./disconnect-broker-dialog";
import { UpdateKeyDialog } from "./update-key-dialog";

export function BrokerConnectionCard({
	connection,
}: {
	connection: BrokerConnectionView;
}) {
	const { account, lastError } = connection;
	const undecided = reviewRows(connection);
	return (
		<li className="space-y-3 py-4 first:pt-0 last:pb-0">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<p className="truncate text-sm font-medium">
							{connection.portfolioName}
						</p>
						{account && (
							<AccountKindBadge
								kind={account.isDemo ? AccountKind.Demo : AccountKind.Real}
							/>
						)}
						<StatusPill connection={connection} />
					</div>
					<p className="text-xs text-muted-foreground mt-0.5">
						{describeAccount(connection)} · key ending {connection.keyHint}
					</p>
				</div>
				<ConnectionActions connection={connection} />
			</div>
			{account && <AccountFigures account={account} />}
			{lastError && (
				<p role="alert" className="text-sm text-destructive">
					{lastError}
				</p>
			)}
			{undecided > 0 && (
				<div className="flex flex-wrap items-center gap-2 text-sm">
					<span>{needsDecision(undecided)}.</span>
					<BrokerReviewDialog reviews={connection.reviews} />
				</div>
			)}
			<BalanceCheck connection={connection} />
		</li>
	);
}

const describeAccount = ({
	broker,
	account,
	externalAccountId,
}: BrokerConnectionView) =>
	[
		`${BROKER_INFO[broker].name} ${externalAccountId}`,
		account?.type,
		account?.leverage && `1:${account.leverage}`,
	]
		.filter(Boolean)
		.join(" · ");

function statusOf(connection: BrokerConnectionView): {
	label: string;
	variant: BadgeProps["variant"];
} {
	if (connection.status === BrokerConnectionStatus.KeyRejected)
		return {
			label: "Needs a new key",
			variant: "warning",
		};
	if (connection.lastError)
		return {
			label: "Last sync failed",
			variant: "warning",
		};
	return { label: "Connected", variant: "secondary" };
}

function StatusPill({ connection }: { connection: BrokerConnectionView }) {
	const { label, variant } = statusOf(connection);
	return <Badge variant={variant}>{label}</Badge>;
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
	return (
		<div className="flex shrink-0 items-center gap-1">
			<Button
				variant="outline"
				size="sm"
				disabled={sync.isPending}
				onClick={() => sync.mutate(connection.id)}
			>
				<RefreshCw className={cn("size-4", sync.isPending && "animate-spin")} />
				{sync.isPending ? "Syncing…" : "Sync now"}
			</Button>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={`More actions for ${connection.portfolioName}`}
					>
						<Ellipsis className="size-4" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuItem onSelect={() => setDialog("key")}>
						<KeyRound className="size-4" />
						Update API key
					</DropdownMenuItem>
					<DropdownMenuItem
						variant="destructive"
						onSelect={() => setDialog("disconnect")}
					>
						<Unlink className="size-4" />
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

function AccountFigures({ account }: { account: BrokerAccountSnapshot }) {
	const figures = [
		["Balance", formatMoney(Number(account.balance), account.currency)],
		["Equity", formatMoney(Number(account.equity), account.currency)],
		["Used margin", formatMoney(Number(account.usedMargin), account.currency)],
		["Open positions", String(account.openPositions)],
	];
	return (
		<div>
			<dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
				{figures.map(([label, value]) => (
					<div key={label}>
						<dt className="text-xs text-muted-foreground">{label}</dt>
						<dd className="text-sm tabular-nums">{value}</dd>
					</div>
				))}
			</dl>
			<p className="mt-2 text-xs text-muted-foreground">
				From the sync on {formatEntryDate(account.capturedAt)}
			</p>
		</div>
	);
}
