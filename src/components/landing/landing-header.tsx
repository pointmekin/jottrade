import { Link } from "@tanstack/react-router";
import { BrandLink } from "@/components/brand-link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GithubMark } from "./github-mark";
import { Place, REPOSITORY_URL } from "./links";
import { WIDTH } from "./scene";
import { StartLink } from "./start-link";

const PLACES = [
	{ place: Place.Rules, name: "Rules" },
	{ place: Place.Habits, name: "Mistakes" },
	{ place: Place.Reviews, name: "Reviews" },
	{ place: Place.YourServer, name: "Self-hosting" },
];

export function LandingHeader() {
	return (
		<header className="sticky top-0 z-40 bg-background">
			<div
				className={cn(WIDTH, "flex h-14 items-center justify-between gap-3")}
			>
				<BrandLink />
				<nav aria-label="Main" className="flex items-center gap-1">
					{PLACES.map(({ place, name }) => (
						<Button
							key={place}
							asChild
							variant="ghost"
							className="max-lg:hidden"
						>
							<a href={`#${place}`}>{name}</a>
						</Button>
					))}
					<Button asChild variant="ghost" className="max-sm:hidden">
						<a href={REPOSITORY_URL}>
							<GithubMark />
							GitHub
						</a>
					</Button>
					<Button asChild variant="ghost">
						<Link to="/sign-in">Sign in</Link>
					</Button>
					<StartLink isShort className="ml-1" />
				</nav>
			</div>
		</header>
	);
}
