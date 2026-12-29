import { cn } from "@/lib/utils";
import { HeroPhone } from "./hero-phone";
import { MockTrades } from "./mock-trades";
import { PenStroke } from "./pen";
import { RepositoryLink } from "./repository-link";
import { WIDTH } from "./scene";
import { StartLink } from "./start-link";

export function Hero() {
	return (
		<section className="relative">
			<div
				className={cn(
					WIDTH,
					"relative z-10 pt-[clamp(2.5rem,8vh,6rem)] lg:min-h-[min(54rem,100svh)]",
				)}
			>
				<h1 className="max-w-[8em] text-[clamp(2.75rem,6.6vw,5.75rem)] font-medium leading-[0.98] tracking-[-0.045em]">
					<span className="block">See which</span> trading mistakes{" "}
					<span className="relative inline-block whitespace-nowrap text-pen">
						cost you money.
						<PenStroke
							isNow
							shape="underline"
							width={4}
							className="absolute inset-x-0 top-[94%] h-[0.24em] w-full"
						/>
					</span>
				</h1>
				<p className="mt-9 max-w-[25rem] text-pretty text-lg/6 text-muted-foreground sm:text-[1.125rem] sm:leading-7">
					JotTrade is a free, open source trading journal. Import your trades,
					write down why you took them, and see how much each kind of mistake
					costs.
				</p>
				<div className="mt-8 flex flex-wrap items-center gap-2">
					<StartLink />
					<RepositoryLink />
				</div>
			</div>
			<HeroPictures />
		</section>
	);
}

/** The app on a screen and on a phone. */
function HeroPictures() {
	return (
		<div className="relative mt-14 h-[430px] sm:h-[540px] lg:absolute lg:inset-0 lg:mt-0 lg:h-auto">
			<div className="absolute top-0 left-[8%] origin-top-left -rotate-5 max-sm:scale-[0.72] sm:left-[12%] lg:top-[36%] lg:left-[max(55%,calc(50%+3rem))]">
				<MockTrades />
			</div>
			<div className="absolute top-6 right-[5%] origin-bottom rotate-7 max-lg:hidden lg:top-[7%] lg:right-[max(4%,calc(50%-38rem))]">
				<HeroPhone />
			</div>
		</div>
	);
}
