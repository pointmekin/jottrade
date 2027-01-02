import { Link } from "@tanstack/react-router";
import { insightsPages } from "@/lib/insights-pages";

/** The four parts of Insights in the page bar. On a phone, the row scrolls sideways. */
export function InsightsNav() {
	return (
		<nav
			aria-label="Insights"
			className="-mx-4 -my-1 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:m-0 md:p-0"
		>
			<ul className="flex w-max gap-0.5">
				{insightsPages.map(({ title, url }) => (
					<li key={url}>
						<Link
							to={url}
							className="touch-area flex h-9 items-center rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:-outline-offset-2 data-[status=active]:bg-secondary data-[status=active]:text-foreground md:h-[30px] md:pointer-coarse:h-10"
						>
							{title}
						</Link>
					</li>
				))}
			</ul>
		</nav>
	);
}
