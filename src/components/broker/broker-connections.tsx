import { Link2 } from "lucide-react";
import { SectionHeading } from "@/components/app-page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrokerConnections } from "@/hooks/use-broker";
import { BrokerConnectionCard } from "./broker-connection-card";
import { ConnectBrokerDialog } from "./connect-broker-dialog";

export function BrokerConnections() {
	const connections = useBrokerConnections();
	return (
		<section
			aria-label="Exness connections"
			className="surface mt-6 space-y-4 p-5"
		>
			<SectionHeading
				title="Exness connections"
				detail="Trades, deposits and account figures sync by themselves."
				actions={
					<ConnectBrokerDialog
						trigger={
							<Button variant="outline" size="sm">
								<Link2 className="size-4" />
								Connect Exness
							</Button>
						}
					/>
				}
			/>
			{connections.isPending && <Skeleton className="h-24 w-full" />}
			{connections.isError && (
				<p role="alert" className="text-sm text-destructive">
					{connections.error.message}
				</p>
			)}
			{connections.data?.length === 0 && (
				<p className="text-sm text-muted-foreground">
					No Exness account is connected. You need an API key from Exness; a
					read-only key is enough.
				</p>
			)}
			{connections.data && connections.data.length > 0 && (
				<ul className="divide-y divide-border">
					{connections.data.map((connection) => (
						<BrokerConnectionCard key={connection.id} connection={connection} />
					))}
				</ul>
			)}
		</section>
	);
}
