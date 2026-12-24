import { Link, type LinkProps } from "@tanstack/react-router";
import { ChevronLeft, Search } from "lucide-react";
import type { ReactNode } from "react";
import { PhoneAccountSwitcher } from "@/components/account/account-switcher";
import { LogTradeButton } from "@/components/log-trade-button";
import { Button } from "@/components/ui/button";
import { useCommandPaletteStore } from "@/lib/command-palette-store";

interface AppPageHeaderProps {
	title: string;
	back?: { to: LinkProps["to"]; label: string };
	/** The filters that decide what the page is about. */
	filters?: ReactNode;
	isLogTradeOpen?: boolean;
}

/** The page bar: where you are, what is filtered, and Log trade. */
export function AppPageHeader({
	title,
	back,
	filters,
	isLogTradeOpen,
}: AppPageHeaderProps) {
	const openCommands = useCommandPaletteStore((state) => state.setIsOpen);
	return (
		<header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center gap-x-2 bg-background px-4 md:flex-nowrap md:pr-6 md:pl-7">
			{back && (
				<Button asChild variant="ghost" size="icon" className="-ml-2">
					<Link to={back.to} aria-label={back.label}>
						<ChevronLeft />
					</Link>
				</Button>
			)}
			<div className="min-w-0 flex-1 md:flex-none">
				<h1 className="page-title truncate">{title}</h1>
				<div className="md:hidden">
					<PhoneAccountSwitcher />
				</div>
			</div>
			{filters && (
				<div className="order-last w-full min-w-0 md:order-none md:w-auto md:flex-1 md:pl-3">
					{filters}
				</div>
			)}
			<div className="ml-auto flex h-14 shrink-0 items-center gap-1">
				<Button
					variant="ghost"
					size="icon"
					aria-label="Open commands"
					className="size-10 md:hidden"
					onClick={() => openCommands(true)}
				>
					<Search />
				</Button>
				<LogTradeButton defaultOpen={isLogTradeOpen} />
			</div>
		</header>
	);
}

interface SectionHeadingProps {
	title: string;
	detail?: string;
	actions?: ReactNode;
}

export function SectionHeading({
	title,
	detail,
	actions,
}: SectionHeadingProps) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<div className="min-w-0">
				<h2 className="text-base font-medium">{title}</h2>
				{detail && <p className="text-xs text-muted-foreground">{detail}</p>}
			</div>
			{actions}
		</div>
	);
}
