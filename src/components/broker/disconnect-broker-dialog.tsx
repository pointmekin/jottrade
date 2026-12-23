import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { BROKER_INFO, Broker } from "@/lib/broker";
import type { BrokerConnectionView } from "@/lib/broker-connection";
import { invalidateImportQueries, QueryKey } from "@/lib/query-keys";
import { disconnectBroker } from "@/server/brokerActions";

export function DisconnectBrokerDialog({
	connection,
	open,
	onOpenChange,
}: {
	connection: BrokerConnectionView;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { name } = BROKER_INFO[connection.broker];
	const queryClient = useQueryClient();
	const disconnect = useMutation({
		mutationFn: () =>
			disconnectBroker({ data: { connectionId: connection.id } }),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: [QueryKey.BrokerConnections] });
			invalidateImportQueries(queryClient);
			toast.success(`${name} disconnected`);
			onOpenChange(false);
		},
	});
	return (
		<AlertDialog
			open={open}
			onOpenChange={(next) => !disconnect.isPending && onOpenChange(next)}
		>
			<AlertDialogContent className="border-border bg-popover text-popover-foreground">
				<AlertDialogHeader>
					<AlertDialogTitle>
						Disconnect {name} {connection.externalAccountId}?
					</AlertDialogTitle>
					<AlertDialogDescription>
						JotTrade deletes the saved API key and stops the sync. The trades
						and account entries stay in {connection.portfolioName}. Also delete
						the key in{" "}
						{connection.broker === Broker.Binance
							? "Binance API Management"
							: "your Exness Personal Area"}
						.
					</AlertDialogDescription>
				</AlertDialogHeader>
				{disconnect.isError && (
					<p role="alert" className="text-sm text-destructive">
						{disconnect.error.message}
					</p>
				)}
				<AlertDialogFooter>
					<AlertDialogCancel disabled={disconnect.isPending}>
						Cancel
					</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						disabled={disconnect.isPending}
						onClick={(event) => {
							event.preventDefault();
							disconnect.mutate();
						}}
					>
						{disconnect.isPending ? "Disconnecting…" : "Disconnect"}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
