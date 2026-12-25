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
	onClose,
}: {
	defaultOpen: boolean;
	initialDraft?: TradeCaptureDraft;
	trigger?: ReactNode;
	disabled?: boolean;
	onClose?: () => void;
}) {
	const [isOpen, setIsOpen] = useState(defaultOpen);
	// A link can ask for the panel while its page is already open.
	const [wasAsked, setWasAsked] = useState(defaultOpen);
	// An opening during the closing animation must start a new form, not show the saved one.
	const [openings, setOpenings] = useState(0);
	const open = () => {
		if (!isOpen) setOpenings((count) => count + 1);
		setIsOpen(true);
	};
	if (defaultOpen !== wasAsked) {
		setWasAsked(defaultOpen);
		if (defaultOpen) open();
	}
	const handleOpenChange = (next: boolean) => {
		if (next) return open();
		setIsOpen(false);
		onClose?.();
	};
	const isDesktop = !useIsMobile();
	const close = () => handleOpenChange(false);
	const { data: session } = authClient.useSession();
	const { activeAccount } = useAccounts();
	const hasDraft = useHasTradeDraft(session?.user.id, activeAccount?.id);

	return (
		<Drawer
			open={isOpen}
			onOpenChange={handleOpenChange}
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
					// Vaul draws more panel past the edge, which shows beside a panel with a margin.
					"bg-popover text-popover-foreground after:hidden",
					isDesktop
						? "inset-y-2 right-2 w-[432px] max-w-[calc(100%-1rem)] rounded-xl border border-border shadow-lg"
						: "inset-0 h-dvh",
				)}
			>
				<TradeEntryForm
					key={`${initialDraft?.portfolioId}-${openings}`}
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
