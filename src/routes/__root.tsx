import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	ScriptOnce,
	Scripts,
	useLocation,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { lazy, Suspense } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { BottomNav } from "@/components/bottom-nav";
import { NotFound } from "@/components/not-found";
import { ThemeProvider } from "@/components/theme-provider";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { useCommandPaletteStore } from "@/lib/command-palette-store";
import { cn } from "@/lib/utils";
import TanStackQueryDevtools from "../integrations/tanstack-query/devtools";
import appCss from "../styles.css?url";

// The public pages have no commands, so they do not load them.
const CommandPalette = lazy(() =>
	import("@/components/command-palette/command-palette").then((module) => ({
		default: module.CommandPalette,
	})),
);

const THEME_STORAGE_KEY = "vite-ui-theme";
const DEFAULT_THEME = "dark";

// Runs before hydration so the first paint already has the stored theme.
const themeScript = `(function () {
	try {
		var theme = localStorage.getItem("${THEME_STORAGE_KEY}") || "${DEFAULT_THEME}";
		if (theme === "system") {
			theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
		}
		document.documentElement.classList.add(theme);
	} catch (e) {}
})()`;

interface MyRouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "JotTrade" },
			{ name: "application-name", content: "JotTrade" },
			{ name: "apple-mobile-web-app-title", content: "JotTrade" },
			{
				name: "theme-color",
				content: "#ffffff",
				media: "(prefers-color-scheme: light)",
			},
			{
				name: "theme-color",
				content: "#131313",
				media: "(prefers-color-scheme: dark)",
			},
		],
		links: [
			{ rel: "stylesheet", href: appCss },
			{ rel: "manifest", href: "/manifest.webmanifest" },
			{ rel: "icon", href: "/favicon.ico", sizes: "48x48" },
			{ rel: "icon", href: "/icons/icon.svg", type: "image/svg+xml" },
			{ rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
		],
	}),

	shellComponent: RootDocument,
	notFoundComponent: NotFound,
});

function RootDocument({ children }: { children: React.ReactNode }) {
	const location = useLocation();
	const { isOpen: isFindOpen, setIsOpen: setIsFindOpen } =
		useCommandPaletteStore();

	const hideSidebarRoutes = [
		"/sign-in",
		"/sign-up",
		"/forgot-password",
		"/reset-password",
		"/two-factor",
	];
	const shouldHideSidebar =
		location.pathname === "/" ||
		hideSidebarRoutes.some((route) => location.pathname.startsWith(route));

	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<HeadContent />
				<ScriptOnce>{themeScript}</ScriptOnce>
			</head>
			<body className="bg-background antialiased">
				<SidebarProvider>
					{!shouldHideSidebar && (
						<>
							<aside aria-label="Sidebar" className="hidden md:block">
								<AppSidebar />
							</aside>
							<BottomNav />
						</>
					)}
					<ThemeProvider
						defaultTheme={DEFAULT_THEME}
						storageKey={THEME_STORAGE_KEY}
					>
						{!shouldHideSidebar && (
							<Suspense>
								<CommandPalette
									open={isFindOpen}
									onOpenChange={setIsFindOpen}
								/>
							</Suspense>
						)}
						<div
							className={cn(
								"w-full min-w-0 transform-gpu",
								!shouldHideSidebar && "pb-16 md:pb-0",
							)}
						>
							{children}
						</div>
						<Toaster />
					</ThemeProvider>
				</SidebarProvider>
				<TanStackDevtools
					config={{ position: "bottom-right" }}
					plugins={[
						{
							name: "Tanstack Router",
							render: <TanStackRouterDevtoolsPanel />,
						},
						TanStackQueryDevtools,
					]}
				/>
				<Scripts />
			</body>
		</html>
	);
}
