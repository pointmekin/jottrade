import { Link } from "@tanstack/react-router";
import { ScrollPart, useScrollProgress } from "@/hooks/use-scroll-progress";
import { MARK_BAR, MARK_BARS, MARK_DOT, MARK_SIZE } from "@/lib/brand-mark";
import { cn } from "@/lib/utils";
import { LICENCE_URL, REPOSITORY_URL, SELF_HOSTING_URL } from "./links";
import { BigTitle, WIDTH } from "./scene";
import { StartLink } from "./start-link";
import { during } from "./values";

/** The mark builds itself: one bar up, one bar down, and the dot of the pen falls in its place. */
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
					style={during(0.35 + index * 0.13, 0.55 + index * 0.13)}
				/>
			))}
			<circle
				{...MARK_DOT}
				className="scene-part fill-pen [transform:translateY(calc((1-var(--e))*-20px))]"
				style={during(0.62, 0.92)}
			/>
		</svg>
	);
}

export function LastWord() {
	const scene = useScrollProgress<HTMLElement>(ScrollPart.Enter);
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
						Up, down, and what you wrote about it. That is the whole idea, and
						the logo.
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
						GitHub
					</a>
					<a className={LINK} href={SELF_HOSTING_URL}>
						Host it yourself
					</a>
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
