import { Link2 } from "lucide-react";
import { NoImportInSample } from "@/components/sample/sample-notice";
import { SettingsSection } from "@/components/settings/settings-section";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { useBrokerConnections } from "@/hooks/use-broker";
import { BROKER_INFO, Broker } from "@/lib/broker";
import { cn } from "@/lib/utils";
import { BROKER_ROW, BrokerConnectionRow } from "./broker-connection-row";
import { ConnectBrokerDialog } from "./connect-broker-dialog";

export function BrokerConnections() {
	const connections = useBrokerConnections();
	const { activeAccount } = useAccounts();
	return (
		<SettingsSection
			title="Brokers"
			detail="Read-only. JotTrade cannot place orders."
			isPanel
		>
			{connections.isPending && (
				<div className="space-y-2">
					<output className="sr-only">Loading brokers</output>
					<Skeleton className="h-9 w-full" />
					<Skeleton className="h-9 w-full" />
				</div>
			)}
			{connections.isError && (
				<div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
					{connections.error.message}
					<Button
						variant="outline"
						size="sm"
						onClick={() => connections.refetch()}
					>
						Retry
					</Button>
				</div>
			)}
			{connections.data?.length === 0 && (
				<p className="text-sm text-muted-foreground">
					No broker is connected. You need an API key from Exness or Binance; a
					read-only key is enough.
				</p>
			)}
			{connections.data && connections.data.length > 0 && (
				<div>
					<div
						aria-hidden
						className={cn(
							BROKER_ROW,
							"h-[30px] text-xs text-faint max-md:hidden",
						)}
					>
						<span>Broker</span>
						<span>Goes to</span>
						<span>Status</span>
					</div>
					<ul className="max-md:space-y-4">
						{connections.data.map((connection) => (
							<BrokerConnectionRow
								key={connection.id}
								connection={connection}
							/>
						))}
					</ul>
				</div>
			)}
			{activeAccount?.isSample ? (
				<NoImportInSample />
			) : (
				<div className="flex flex-wrap gap-2">
					{Object.values(Broker).map((broker) => (
						<ConnectBrokerDialog
							key={broker}
							broker={broker}
							trigger={
								<Button variant="outline">
									<Link2 />
									Connect {BROKER_INFO[broker].name}
								</Button>
							}
						/>
					))}
				</div>
			)}
		</SettingsSection>
	);
}
