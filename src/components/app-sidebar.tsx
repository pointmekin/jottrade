import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { PanelLeft, PanelLeftClose, Search } from "lucide-react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { AccountSwitcher } from "@/components/account/account-switcher";
import { BrandMark } from "@/components/brand-mark";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	useSidebar,
} from "@/components/ui/sidebar";
import { useReviewQueueCount } from "@/hooks/use-review-queue";
import { useCommandPaletteStore } from "@/lib/command-palette-store";
import { type NavItem, pageItems, settingsItem } from "@/lib/nav-items";

function isPlainPrimaryMouseEvent(event: ReactMouseEvent<HTMLAnchorElement>) {
	const target = event.currentTarget.getAttribute("target");
	return (
		event.button === 0 &&
		!(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) &&
		!event.defaultPrevented &&
		(!target || target === "_self")
	);
}

const NAV_CLASS = "h-[30px] pointer-coarse:h-10 data-[active=true]:font-normal";

function SidebarLink({
	item,
	children,
}: {
	item: NavItem;
	children?: ReactNode;
}) {
	const router = useRouter();
	const { pathname } = useLocation();
	const isActive = pathname === item.url || pathname.startsWith(`${item.url}/`);
	return (
		<SidebarMenuItem>
			<SidebarMenuButton
				asChild
				isActive={isActive}
				tooltip={item.title}
				className={NAV_CLASS}
			>
				<Link
					to={item.url}
					onMouseDown={(event) => {
						if (isPlainPrimaryMouseEvent(event))
							router.navigate({ to: item.url });
					}}
					onClick={(event) => {
						if (event.detail > 0 && isPlainPrimaryMouseEvent(event))
							event.preventDefault();
					}}
				>
					<item.icon className="size-4" />
					<span className="flex-1">{item.title}</span>
					{children}
				</Link>
			</SidebarMenuButton>
		</SidebarMenuItem>
	);
}

/** The closed trades that wait for a review, as the Reviews page counts them. */
function ReviewsDue() {
	const total = useReviewQueueCount().data;
	if (!total) return null;
	return (
		<span className="text-xs text-faint group-data-[collapsible=icon]:hidden">
			{total}
			<span className="sr-only"> to review</span>
		</span>
	);
}

export function AppSidebar() {
	const { state, toggleSidebar } = useSidebar();
	const openFind = useCommandPaletteStore((store) => store.setIsOpen);
	const isCollapsed = state === "collapsed";

	return (
		<Sidebar collapsible="icon" className="group-data-[side=left]:border-r-0">
			<div className="flex min-h-12 shrink-0 items-center justify-between gap-2 px-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1 group-data-[collapsible=icon]:pt-3.5">
				{isCollapsed ? (
					<BrandMark />
				) : (
					<p className="flex min-w-0 items-center gap-[7px] pl-2 text-base font-semibold text-sidebar-accent-foreground">
						<BrandMark />
						<span className="truncate">JotTrade</span>
					</p>
				)}
				<button
					type="button"
					onClick={toggleSidebar}
					aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
					className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
				>
					{isCollapsed ? (
						<PanelLeft className="size-4" />
					) : (
						<PanelLeftClose className="size-4" />
					)}
				</button>
			</div>
			<SidebarContent className="gap-3 px-2 pb-2">
				<AccountSwitcher />
				<nav aria-label="Main">
					<SidebarMenu className="gap-0">
						{pageItems.map((item) => (
							<SidebarLink key={item.url} item={item}>
								{item.url === "/reviews" && <ReviewsDue />}
							</SidebarLink>
						))}
					</SidebarMenu>
				</nav>
			</SidebarContent>
			<SidebarFooter className="p-2">
				<SidebarMenu className="gap-0">
					<SidebarMenuItem>
						<SidebarMenuButton
							onClick={() => openFind(true)}
							tooltip="Find or ask (⌘K / Ctrl+K)"
							className={NAV_CLASS}
						>
							<Search className="size-4" />
							<span>Find or ask</span>
						</SidebarMenuButton>
					</SidebarMenuItem>
					<SidebarLink item={settingsItem} />
				</SidebarMenu>
			</SidebarFooter>
		</Sidebar>
	);
}
