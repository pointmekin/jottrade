import { Button } from "@/components/ui/button";
import { ScrollPart, useScrollProgress } from "@/hooks/use-scroll-progress";
import { cn } from "@/lib/utils";
import { HeroPhone } from "./hero-phone";
import { REPOSITORY_URL } from "./links";
import { MockTrades } from "./mock-trades";
import { PenStroke } from "./pen";
import { WIDTH } from "./scene";
import { StartLink } from "./start-link";

export function Hero() {
	const scene = useScrollProgress<HTMLElement>(ScrollPart.Leave);
	return (
		<section ref={scene} className="scene scene-start relative">
			<div
				className={cn(
					WIDTH,
					"relative z-10 pt-[clamp(2.5rem,8vh,6rem)] lg:min-h-[min(54rem,100svh)]",
				)}
			>
				<h1 className="max-w-[7em] text-[clamp(2.75rem,6.6vw,5.75rem)] font-medium leading-[0.98] tracking-[-0.045em]">
					<span className="block">Your broker</span> keeps score.{" "}
					<span className="relative inline-block text-pen">
						Write down why.
						<PenStroke
							isNow
							shape="underline"
							width={4}
							className="absolute inset-x-0 top-[94%] h-[0.24em] w-full"
						/>
					</span>
				</h1>
				<p className="mt-9 max-w-[25rem] text-pretty text-lg/6 text-muted-foreground sm:text-[1.125rem] sm:leading-7">
					JotTrade is a trading journal. It puts each result next to what you
					thought, and shows what your habits add up to.
				</p>
				<div className="mt-8 flex flex-wrap items-center gap-2">
					<StartLink />
					<Button
						asChild
						size="lg"
						variant="outline"
						className="h-12 px-5 text-base"
					>
						<a href={REPOSITORY_URL}>See the code</a>
					</Button>
				</div>
				<p className="mt-4 text-base text-muted-foreground">
					Free and open source.
				</p>
			</div>
			<HeroPictures />
		</section>
	);
}

/** The app on a screen and on a phone. They turn and drift apart as the page scrolls. */
function HeroPictures() {
	return (
		<div className="relative mt-14 h-[430px] sm:h-[540px] lg:absolute lg:inset-0 lg:mt-0 lg:h-auto">
			<div className="absolute top-0 left-[8%] origin-top-left [transform:rotate(calc(-5deg_+_var(--p)*7deg))_translateY(calc(var(--p)*-40px))] max-sm:scale-[0.72] sm:left-[12%] lg:top-[36%] lg:left-[max(55%,calc(50%+3rem))]">
				<MockTrades />
			</div>
			<div className="absolute top-6 right-[5%] origin-bottom [transform:rotate(calc(7deg_-_var(--p)*12deg))_translateY(calc(var(--p)*-190px))] max-lg:hidden lg:top-[7%] lg:right-[max(4%,calc(50%-38rem))]">
				<HeroPhone />
			</div>
		</div>
	);
}
