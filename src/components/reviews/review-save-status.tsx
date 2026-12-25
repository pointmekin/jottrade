import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import type { SaveStatus } from "@/lib/review-autosave";

const LABELS: Record<SaveStatus, string> = {
	saved: "Saved",
	local: "Changes saved on this device",
	saving: "Saving...",
	error: "Couldn't save to your account. Your draft is kept.",
	conflict:
		"Changed elsewhere. Reload to compare before choosing which text to save.",
	"storage-error": "Device storage failed. Copy your text before leaving.",
};
const OFFLINE_LABEL = "Offline. Saved on this device only.";
function subscribeOnline(onChange: () => void) {
	window.addEventListener("online", onChange);
	window.addEventListener("offline", onChange);
	return () => {
		window.removeEventListener("online", onChange);
		window.removeEventListener("offline", onChange);
	};
}
export function ReviewSaveStatus({
	status,
	error,
	retry,
	reload,
	resolve,
	serverText,
}: {
	status: SaveStatus;
	error: string | null;
	retry: () => void;
	reload: () => void;
	resolve: (keep: boolean) => void;
	serverText: string;
}) {
	const isOnline = useSyncExternalStore(
		subscribeOnline,
		() => navigator.onLine,
		() => true,
	);
	const label =
		status === "error" && !isOnline ? OFFLINE_LABEL : LABELS[status];
	return (
		<div className="space-y-2 text-xs" aria-live="polite">
			<p
				role={
					status === "error" || status === "storage-error" ? "alert" : "status"
				}
			>
				{label}
			</p>
			{error && <p className="text-warning">{error}</p>}
			{(status === "error" || status === "storage-error") && (
				<Button variant="outline" size="sm" onClick={retry}>
					Retry save
				</Button>
			)}
			{status === "conflict" && (
				<div className="space-y-2">
					<p>Server text:</p>
					<p className="max-h-40 overflow-auto whitespace-pre-wrap rounded border p-2 text-pen">
						{serverText || <span className="text-muted-foreground">Empty</span>}
					</p>
					<div className="flex flex-wrap gap-2">
						<Button size="sm" variant="outline" onClick={reload}>
							Reload server text
						</Button>
						<Button size="sm" onClick={() => resolve(true)}>
							Keep my draft
						</Button>
						<Button size="sm" variant="outline" onClick={() => resolve(false)}>
							Use server text
						</Button>
					</div>
				</div>
			)}
		</div>
	);
}
