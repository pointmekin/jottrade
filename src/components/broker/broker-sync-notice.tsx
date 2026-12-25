import { Link } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccountWarnings } from "@/hooks/use-account-warnings";
import { useAccounts } from "@/hooks/use-accounts";
import { useBrokerConnections, useSyncBroker } from "@/hooks/use-broker";
import type { AccountGroup } from "@/lib/account-group";
import { BROKER_INFO } from "@/lib/broker";
import { needsDecision, reviewRows } from "@/lib/broker-connection";
import { formatEntryDate } from "@/lib/journal-format";
import { deviceClock } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import { BrokerReviewDialog } from "./broker-review-dialog";

/** The accounts whose broker needs something. The numbers of all accounts can be old because of them. */
function GroupSyncNotice({ group }: { group: AccountGroup }) {
	const warnings = useAccountWarnings();
	const shown = group.accounts.flatMap(({ id, name }) => {
		const text = warnings.get(id);
		return text ? [{ id, text: `${name}: ${text}` }] : [];
	});
	if (!shown.length) return null;
	return (
		<section
			aria-label="Broker sync"
			className="space-y-1 rounded-md border border-border bg-hover px-3 py-2 text-sm"
		>
			{shown.map(({ id, text }) => (
				<p key={id} className="break-words text-warning">
					{text}
				</p>
			))}
			<Link
				to="/settings/brokers"
				className="inline-block underline-offset-4 hover:underline pointer-coarse:py-1.5"
			>
				Connections
			</Link>
		</section>
	);
}

/** The sync state of the active account, above its journal. */
export function BrokerSyncNotice() {
	const { activeAccount, group } = useAccounts();
	const connections = useBrokerConnections();
	const sync = useSyncBroker();
	const connection = connections.data?.find(
		(item) => item.portfolioId === activeAccount?.id,
	);
	if (group) return <GroupSyncNotice group={group} />;
	if (!connection) return null;
	const { name } = BROKER_INFO[connection.broker];
	const undecided = reviewRows(connection);
	return (
		<section
			aria-label={`${name} sync`}
			className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-border bg-hover px-3 py-2 text-sm"
		>
			<RefreshCw
				className={cn(
					"size-4 text-muted-foreground",
					sync.isPending && "animate-spin",
				)}
				aria-hidden="true"
			/>
			{connection.lastError ? (
				<span className="text-warning">{connection.lastError}</span>
			) : (
				<span>
					Synced with {name}{" "}
					{formatEntryDate(connection.lastSyncedAt, deviceClock().timeZone)}
				</span>
			)}
			{undecided > 0 && (
				<span className="flex items-center gap-2">
					{needsDecision(undecided)}.
					<BrokerReviewDialog reviews={connection.reviews} />
				</span>
			)}
			<div className="ml-auto flex items-center gap-3">
				<Button
					asChild
					variant="link"
					size="sm"
					className="h-auto px-0 pointer-coarse:h-auto pointer-coarse:px-0"
				>
					<Link to="/settings/brokers">Connection</Link>
				</Button>
				<Button
					variant="link"
					size="sm"
					className="h-auto px-0 pointer-coarse:h-auto pointer-coarse:px-0"
					disabled={sync.isPending}
					onClick={() => sync.mutate(connection.id)}
				>
					{sync.isPending ? "Syncing…" : "Sync now"}
				</Button>
			</div>
		</section>
	);
}
