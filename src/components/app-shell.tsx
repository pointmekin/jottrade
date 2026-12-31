import { useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { BottomNav } from "@/components/bottom-nav";
import { LazyCommandPalette } from "@/components/command-palette/lazy-command-palette";
import { SidebarProvider } from "@/components/ui/sidebar";
import { HiddenAmountsContext } from "@/hooks/use-money";
import { useHiddenAmountsStore } from "@/lib/hidden-amounts-store";
import { cn } from "@/lib/utils";

/**
 * The navigation around each page of the app. Do not import it in the root route: the public
 * pages would then load all of it.
 */
export function AppShell({ children }: { children: ReactNode }) {
	const { pathname } = useLocation();
	const isHidden = useHiddenAmountsStore((state) => state.isHidden);
	// Catch up has its own two buttons at the bottom of a phone.
	const isFullScreen = pathname.startsWith("/reviews/catch-up");
	// An AI tool opened this page to ask one question, so there is no way to another page.
	const isAlone = pathname === "/connect";
	return (
		<HiddenAmountsContext value={isHidden}>
			<SidebarProvider>
				{!isAlone && (
					<aside aria-label="Sidebar" className="hidden md:block">
						<AppSidebar />
					</aside>
				)}
				{!isFullScreen && !isAlone && <BottomNav />}
				{!isAlone && <LazyCommandPalette />}
				<div
					className={cn(
						"w-full min-w-0 transform-gpu",
						!isFullScreen && !isAlone && "pb-16 md:pb-0",
					)}
				>
					{children}
				</div>
			</SidebarProvider>
		</HiddenAmountsContext>
	);
}
