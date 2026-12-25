import { Plus } from "lucide-react";
import { useCallback, useRef } from "react";
import { LogTradeDrawer } from "@/components/journal/log-trade-drawer";
import { useAccounts } from "@/hooks/use-accounts";
import { useLogTradeShortcut } from "@/hooks/use-log-trade-shortcut";
import { useHasTradeDraft } from "@/hooks/use-trade-draft";
import { authClient } from "@/lib/auth-client";

/** Log trade in the page bar. N presses it, so focus returns here when the panel closes. */
export function LogTradeButton({
	defaultOpen = false,
	onClose,
}: {
	defaultOpen?: boolean;
	onClose?: () => void;
}) {
	const { data: session } = authClient.useSession();
	const { activeAccount } = useAccounts();
	const hasDraft = useHasTradeDraft(session?.user.id, activeAccount?.id);
	const wrapperRef = useRef<HTMLDivElement>(null);
	useLogTradeShortcut(
		useCallback(() => wrapperRef.current?.querySelector("button")?.click(), []),
	);

	return (
		<div
			ref={wrapperRef}
			className="shrink-0 max-md:[&>button]:h-10 max-md:[&>button]:min-w-10"
		>
			<LogTradeDrawer
				defaultOpen={defaultOpen}
				onClose={onClose}
				trigger={
					<>
						<Plus className="md:hidden" />
						<span className="max-md:sr-only">Log trade</span>
						{hasDraft && (
							<span className="rounded-sm bg-primary-foreground/20 px-1.5 text-xs">
								Draft
							</span>
						)}
					</>
				}
			/>
		</div>
	);
}
