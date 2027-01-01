import { Link } from "@tanstack/react-router";
import { usePlayInView } from "@/hooks/use-play-in-view";
import { MARK_BAR, MARK_BARS, MARK_DOT, MARK_SIZE } from "@/lib/brand-mark";
import { cn } from "@/lib/utils";
import { GithubMark } from "./github-mark";
import { LICENCE_URL, REPOSITORY_URL, SELF_HOSTING_URL } from "./links";
import { BigTitle, WIDTH } from "./scene";
import { StartLink } from "./start-link";
import { during } from "./values";

/** The mark builds itself: one bar up, one bar down, and the dot of the pen drops in its place. It stays inside the space above the mark. */
function BigMark() {
	return (
		<svg
			aria-hidden="true"
			viewBox={`0 0 ${MARK_SIZE} ${MARK_SIZE}`}
			className="pointer-events-none w-[min(70vw,24rem)] shrink-0 overflow-visible"
		>
			{MARK_BARS.map((bar, index) => (
				<rect
					key={bar.x}
					{...bar}
					{...MARK_BAR}
					className={cn(
						"scene-part fill-foreground [transform:scaleY(var(--e))]",
						index === 0 ? "origin-[0_11px]" : "origin-[0_7px]",
					)}
					style={during(0.05 + index * 0.2, 0.4 + index * 0.2)}
				/>
			))}
			<circle
				{...MARK_DOT}
				className="scene-part fill-pen scene-show [transform:translateY(calc((1-var(--e))*-4px))]"
				style={during(0.6, 0.95)}
			/>
		</svg>
	);
}

export function LastWord() {
	const scene = usePlayInView<HTMLElement>();
	return (
		<section ref={scene} className="scene overflow-x-clip py-28 lg:py-40">
			<div
				className={cn(
					WIDTH,
					"flex flex-col-reverse items-start gap-14 lg:flex-row lg:items-center lg:justify-between",
				)}
			>
				<div>
					<BigTitle first="Start with" second="today's trades." />
					<p className="mt-8 mb-8 max-w-[28rem] text-lg/6 text-muted-foreground sm:text-[1.125rem] sm:leading-7 md:ml-(--poster-step)">
						Create a free account. Then import your trades, or log the first one
						by hand.
					</p>
					<StartLink className="md:ml-(--poster-step)" />
				</div>
				<BigMark />
			</div>
		</section>
	);
}

const LINK =
	"rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline pointer-coarse:py-2";

export function LandingFooter() {
	return (
		<footer className="border-t">
			<div
				className={cn(
					WIDTH,
					"flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-7 text-base",
				)}
			>
				<p className="text-muted-foreground">
					All trades on this page are invented.
				</p>
				<nav aria-label="More" className="flex flex-wrap gap-x-6 gap-y-2">
					<a className={LINK} href={REPOSITORY_URL}>
						<GithubMark className="mr-1.5 inline-block align-[-0.125em]" />
						GitHub
					</a>
					<a className={LINK} href={SELF_HOSTING_URL}>
						Host it yourself
					</a>
					<Link className={LINK} to="/ai-tools">
						AI tools
					</Link>
					<a className={LINK} href={LICENCE_URL}>
						Licence (AGPL-3.0)
					</a>
					<Link className={LINK} to="/sign-in">
						Sign in
					</Link>
				</nav>
			</div>
		</footer>
	);
}
