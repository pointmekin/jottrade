import {
	createFileRoute,
	Link,
	Outlet,
	useLocation,
} from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";
import { useIsMobile } from "@/hooks/use-mobile";
import { pageTitle } from "@/lib/page-title";
import { settingsPages } from "@/lib/settings-pages";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/settings")({
	head: pageTitle("Settings"),
	component: SettingsLayout,
	ssr: false,
});

function SettingsLayout() {
	const { pathname } = useLocation();
	const isMobile = useIsMobile();
	const page = settingsPages.find(({ url }) => pathname.startsWith(url));
	const phonePage = isMobile ? page : undefined;

	return (
		<div className="app-page">
			<AppPageHeader
				title={phonePage?.title ?? "Settings"}
				back={phonePage && { to: "/settings", label: "Back to Settings" }}
			/>
			<main className="page-frame md:grid md:grid-cols-[180px_minmax(0,1fr)] md:gap-8 md:pt-4">
				<nav aria-label="Settings" className={cn(page && "max-md:hidden")}>
					<ul className="md:sticky md:top-18 md:-ml-2">
						{settingsPages.map(({ title, url }) => (
							<li key={url}>
								<Link
									to={url}
									className="flex h-12 items-center justify-between rounded-md text-base transition-colors hover:text-foreground data-[status=active]:bg-secondary data-[status=active]:text-foreground md:h-[30px] md:px-2 md:text-sm md:text-muted-foreground md:hover:bg-secondary md:pointer-coarse:h-10"
								>
									{title}
									<ChevronRight className="size-4 text-muted-foreground md:hidden" />
								</Link>
							</li>
						))}
					</ul>
				</nav>
				<div className="min-w-0">
					<Outlet />
				</div>
			</main>
		</div>
	);
}
