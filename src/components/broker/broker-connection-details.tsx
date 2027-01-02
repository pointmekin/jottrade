import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useMoney } from "@/hooks/use-money";
import { authClient } from "@/lib/auth-client";
import type {
	BrokerAccountSnapshot,
	BrokerConnectionView,
} from "@/lib/broker-connection";
import { ImportKind } from "@/lib/import-batch";
import { formatEntryDate } from "@/lib/journal-format";
import { QueryKey } from "@/lib/query-keys";
import { plural } from "@/lib/risk-rule-format";
import { deviceClock } from "@/lib/trading-day";
import { getImportHistory } from "@/server/importActions";
import { BalanceCheck } from "./balance-check";

const RECENT_SYNCS = 5;

export function BrokerConnectionDetails({
	connection,
}: {
	connection: BrokerConnectionView;
}) {
	const { account, keyHint } = connection;
	const facts = [
		account && `${account.type} account`,
		account?.leverage && `leverage 1:${account.leverage}`,
		`key ending ${keyHint}`,
	].filter(Boolean);
	return (
		<div className="space-y-4">
			{account && <AccountFigures account={account} />}
			<p className="text-xs text-muted-foreground">
				{facts.join(", ")}
				{account &&
					`, figures from ${formatEntryDate(account.capturedAt, deviceClock().timeZone)}`}
			</p>
			<BalanceCheck connection={connection} />
			<RecentSyncs connection={connection} />
		</div>
	);
}

function AccountFigures({ account }: { account: BrokerAccountSnapshot }) {
	const { formatMoney } = useMoney();
	const figures = [
		["Balance", formatMoney(Number(account.balance), account.currency)],
		["Equity", formatMoney(Number(account.equity), account.currency)],
		["Used margin", formatMoney(Number(account.usedMargin), account.currency)],
		["Open positions", String(account.openPositions)],
	];
	return (
		<dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
			{figures.map(([label, value]) => (
				<div key={label}>
					<dt className="text-xs text-muted-foreground">{label}</dt>
					<dd className="text-sm">{value}</dd>
				</div>
			))}
		</dl>
	);
}

/** A sync that finds nothing new leaves no record, so the list has only syncs with changes. */
function RecentSyncs({
	connection: { id, portfolioId },
}: {
	connection: BrokerConnectionView;
}) {
	const { data: session } = authClient.useSession();
	const history = useQuery({
		// The first page of the import history of this account.
		queryKey: [
			QueryKey.ImportBatches,
			session?.user.id,
			portfolioId,
			undefined,
		],
		queryFn: () => getImportHistory({ data: { portfolioId } }),
		enabled: Boolean(session?.user.id),
	});
	const syncs = history.data
		?.filter(
			// A staged batch holds records that wait for a decision. It changed nothing.
			(batch) => batch.brokerConnectionId === id && batch.state !== "staged",
		)
		.slice(0, RECENT_SYNCS);
	return (
		<div className="space-y-1 text-sm">
			<p className="text-xs text-muted-foreground">Recent syncs with changes</p>
			{history.isPending && <p>Loading syncs…</p>}
			{history.isError && (
				<div role="alert" className="flex flex-wrap items-center gap-3">
					The syncs did not load.
					<Button variant="outline" size="sm" onClick={() => history.refetch()}>
						Retry
					</Button>
				</div>
			)}
			{syncs?.length === 0 && <p>No recent sync has changed this account.</p>}
			<ul>
				{syncs?.map((sync) => (
					<li key={sync.id}>
						<Link
							to="/settings/data"
							search={{ batch: sync.id }}
							className="inline-flex min-h-[30px] items-center gap-3 hover:underline pointer-coarse:min-h-11"
						>
							<span className="text-muted-foreground">
								{formatEntryDate(sync.createdAt, deviceClock().timeZone)}
							</span>
							{sync.kind === ImportKind.Trades
								? plural(sync.summary.rows, "trade")
								: plural(sync.summary.rows, "account entry", "account entries")}
						</Link>
					</li>
				))}
			</ul>
		</div>
	);
}
