import { Link } from "@tanstack/react-router";
import { pageItems } from "@/lib/nav-items";

/** The phone navigation: the same pages as the sidebar. */
export function BottomNav() {
	return (
		<nav
			aria-label="Main"
			className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 bg-side md:hidden"
			style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
		>
			{pageItems.map((item) => (
				<Link
					key={item.url}
					to={item.url}
					className="flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-muted-foreground data-[status=active]:text-foreground"
				>
					<item.icon className="size-4" />
					<span className="w-full truncate px-0.5 text-center text-[11px] leading-[14px]">
						{item.title}
					</span>
				</Link>
			))}
		</nav>
	);
}
