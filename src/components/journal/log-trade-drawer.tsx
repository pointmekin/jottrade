import { Plus, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Drawer,
	DrawerClose,
	DrawerContent,
	DrawerTitle,
	DrawerTrigger,
} from "@/components/ui/drawer";
import { useAccounts } from "@/hooks/use-accounts";
import { useIsMobile } from "@/hooks/use-mobile";
import { useHasTradeDraft } from "@/hooks/use-trade-draft";
import { authClient } from "@/lib/auth-client";
import type { TradeCaptureDraft } from "@/lib/trade-capture";
import { cn } from "@/lib/utils";
import { TradeEntryForm } from "./TradeEntryForm";

export function LogTradeDrawer({
	defaultOpen,
	initialDraft,
	trigger,
	disabled,
}: {
	defaultOpen: boolean;
	initialDraft?: TradeCaptureDraft;
	trigger?: ReactNode;
	disabled?: boolean;
}) {
	const [isOpen, setIsOpen] = useState(defaultOpen);
	const isDesktop = !useIsMobile();
	const close = () => setIsOpen(false);
	const { data: session } = authClient.useSession();
	const { activeAccount } = useAccounts();
	const hasDraft = useHasTradeDraft(session?.user.id, activeAccount?.id);

	return (
		<Drawer
			open={isOpen}
			onOpenChange={setIsOpen}
			direction={isDesktop ? "right" : "bottom"}
		>
			<DrawerTrigger asChild>
				<Button disabled={disabled}>
					{trigger ?? (
						<>
							<Plus className="h-4 w-4" />
							Log Trade
							{hasDraft && (
								<span className="rounded-sm bg-primary-foreground/20 px-1.5 text-xs">
									Draft
								</span>
							)}
						</>
					)}
				</Button>
			</DrawerTrigger>
			<DrawerContent
				aria-describedby={undefined}
				className={cn(
					"bg-popover text-popover-foreground",
					isDesktop
						? "inset-y-2 right-2 w-[432px] max-w-[calc(100%-1rem)] rounded-xl border border-border shadow-lg"
						: "inset-0 h-dvh",
				)}
			>
				<TradeEntryForm
					key={initialDraft?.portfolioId}
					initialDraft={initialDraft}
					title={
						<DrawerTitle className="text-lg font-medium">Log trade</DrawerTitle>
					}
					close={
						<DrawerClose asChild>
							<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label="Close"
								className="-mr-1.5"
							>
								<X strokeWidth={1.5} />
							</Button>
						</DrawerClose>
					}
					onSuccess={close}
					onCancel={close}
				/>
			</DrawerContent>
		</Drawer>
	);
}
