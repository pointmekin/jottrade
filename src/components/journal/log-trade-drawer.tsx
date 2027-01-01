import { Plus, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Drawer,
	DrawerClose,
	DrawerContent,
	DrawerTitle,
	DrawerTrigger,
} from "@/components/ui/drawer";
import { useAccounts } from "@/hooks/use-accounts";
import { useLatest } from "@/hooks/use-latest";
import { useIsMobile } from "@/hooks/use-mobile";
import { flushTradeDrafts, useHasTradeDraft } from "@/hooks/use-trade-draft";
import { authClient } from "@/lib/auth-client";
import { useLogTradeStore } from "@/lib/log-trade-store";
import type { TradeCaptureDraft } from "@/lib/trade-capture";
import { cn } from "@/lib/utils";
import { TradeEntryForm } from "./TradeEntryForm";

export function LogTradeDrawer({
	defaultOpen,
	trigger,
	onClose,
}: {
	defaultOpen: boolean;
	trigger?: ReactNode;
	onClose?: () => void;
}) {
	const [isOpen, setIsOpen] = useState(defaultOpen);
	// A link can ask for the panel while its page is already open.
	const [wasAsked, setWasAsked] = useState(defaultOpen);
	// An opening during the closing animation must start a new form, not show the saved one.
	const [openings, setOpenings] = useState(0);
	/** The values that a part of the page asked for, such as the copy of a trade. */
	const [initialDraft, setInitialDraft] = useState<TradeCaptureDraft>();
	const opener = useRef<Element>(null);
	const open = (values?: TradeCaptureDraft) => {
		if (isOpen) return;
		setInitialDraft(values);
		setOpenings((count) => count + 1);
		setIsOpen(true);
	};
	const openRef = useLatest(open);
	useEffect(
		() =>
			useLogTradeStore.subscribe(({ asked }) => {
				opener.current = document.activeElement;
				flushTradeDrafts();
				openRef.current(asked);
			}),
		[openRef],
	);
	const returnFocus = (event: Event) => {
		const button = opener.current;
		opener.current = null;
		if (!(button instanceof HTMLElement) || !button.isConnected) return;
		event.preventDefault();
		button.focus();
	};
	if (defaultOpen !== wasAsked) {
		setWasAsked(defaultOpen);
		if (defaultOpen) open();
	}
	const handleOpenChange = (next: boolean) => {
		if (next) {
			flushTradeDrafts();
			return open();
		}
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
				<Button>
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
				onCloseAutoFocus={returnFocus}
				className={cn(
					// Vaul draws more panel past the edge, which shows beside a panel with a margin.
					"bg-popover text-popover-foreground after:hidden",
					isDesktop
						? "inset-y-2 right-2 w-[432px] max-w-[calc(100%-1rem)] rounded-xl border border-border shadow-lg"
						: "inset-0 h-dvh",
				)}
			>
				<TradeEntryForm
					key={openings}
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
