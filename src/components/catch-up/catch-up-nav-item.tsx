import { Link, useLocation } from "@tanstack/react-router";
import { GalleryHorizontalEnd } from "lucide-react";
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { useReviewQueueCount } from "@/hooks/use-review-queue";
import { useStartCatchUp } from "@/hooks/use-start-catch-up";

/**
 * Under the pages of the sidebar while trades wait. It has no number: Reviews
 * says how many. In a round it is away, because it would start another one.
 */
export function CatchUpNavItem() {
	const { data: total } = useReviewQueueCount();
	const { pathname } = useLocation();
	const start = useStartCatchUp();
	if (!total || pathname === "/reviews/catch-up") return null;
	return (
		<SidebarMenuItem className="mt-3">
			<SidebarMenuButton
				asChild
				tooltip="Catch up"
				className="h-[34px] bg-field font-medium text-foreground hover:bg-pressed pointer-coarse:h-11"
			>
				<Link to="/reviews/catch-up" onClick={start}>
					<GalleryHorizontalEnd strokeWidth={1.5} />
					<span>Catch up</span>
				</Link>
			</SidebarMenuButton>
		</SidebarMenuItem>
	);
}
