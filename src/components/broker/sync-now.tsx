import { Button } from "@/components/ui/button";
import { useSyncBroker } from "@/hooks/use-broker";

export function SyncNow({ connectionId }: { connectionId: number }) {
	const sync = useSyncBroker();
	return (
		<Button
			variant="link"
			size="sm"
			className="h-auto px-0 pointer-coarse:min-h-11 pointer-coarse:px-0"
			disabled={sync.isPending}
			onClick={() => sync.mutate(connectionId)}
		>
			{sync.isPending ? "Syncing…" : "Sync now"}
		</Button>
	);
}
