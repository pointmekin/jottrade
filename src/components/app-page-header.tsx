import { Link, type LinkProps } from "@tanstack/react-router";
import { ChevronLeft, Search } from "lucide-react";
import type { ReactNode } from "react";
import { PhoneAccountSwitcher } from "@/components/account/account-switcher";
import { ArchivedNotice } from "@/components/account/archived-notice";
import { ShowAmountsButton } from "@/components/hidden-amounts";
import { LogTradeButton } from "@/components/log-trade-button";
import { SampleNotice } from "@/components/sample/sample-notice";
import { Button } from "@/components/ui/button";
import { useCommandPaletteStore } from "@/lib/command-palette-store";

interface AppPageHeaderProps {
	title: string;
	back?: {
		to: LinkProps["to"];
		search?: LinkProps["search"];
		label: string;
	};
	/** The filters that decide what the page is about. */
	filters?: ReactNode;
	/** Before Log trade. */
	actions?: ReactNode;
	isLogTradeOpen?: boolean;
	onLogTradeClose?: () => void;
}

/** The page bar: where you are, what is filtered, and Log trade. */
export function AppPageHeader({
	title,
	back,
	filters,
	actions,
	isLogTradeOpen,
	onLogTradeClose,
}: AppPageHeaderProps) {
	const openFind = useCommandPaletteStore((state) => state.setIsOpen);
	// Safari on iOS 26 shows the page above the sticky bar, behind the clock. The band covers it.
	return (
		<>
			<header className="sticky top-0 z-20 flex before:absolute before:inset-x-0 before:bottom-full before:h-32 before:bg-background min-h-14 flex-wrap items-center gap-x-2 bg-background px-4 md:flex-nowrap md:pr-6 md:pl-7">
				{back && (
					<Button asChild variant="ghost" size="icon" className="-ml-2">
						<Link to={back.to} search={back.search} aria-label={back.label}>
							<ChevronLeft />
						</Link>
					</Button>
				)}
				<div className="min-w-0 flex-1 md:flex-none">
					<h1 tabIndex={-1} className="page-title truncate outline-none">
						{title}
					</h1>
					<div className="md:hidden">
						<PhoneAccountSwitcher />
					</div>
				</div>
				{filters && (
					<div className="order-last w-full min-w-0 md:order-none md:w-auto md:flex-1 md:pl-3">
						{filters}
					</div>
				)}
				<div className="ml-auto flex h-14 shrink-0 items-center gap-2">
					<Button
						variant="ghost"
						size="icon"
						aria-label="Find or ask"
						className="size-10 md:hidden"
						onClick={() => openFind(true)}
					>
						<Search />
					</Button>
					<ShowAmountsButton />
					{actions}
					<LogTradeButton
						defaultOpen={isLogTradeOpen}
						onClose={onLogTradeClose}
					/>
				</div>
			</header>
			<SampleNotice />
			<ArchivedNotice />
		</>
	);
}
