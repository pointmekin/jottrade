import { createFileRoute } from "@tanstack/react-router";
import { CandleScene } from "@/components/landing/candle-scene";
import { HabitsScene } from "@/components/landing/habits-scene";
import { Hero } from "@/components/landing/hero";
import { LandingHeader } from "@/components/landing/landing-header";
import { LandingFooter, LastWord } from "@/components/landing/last-word";
import { Markets } from "@/components/landing/markets";
import { Questions } from "@/components/landing/questions";
import { ReviewPhones } from "@/components/landing/review-phones";
import { RulesFirst } from "@/components/landing/rules-first";
import { StripScene } from "@/components/landing/strip-scene";
import { TradesComeIn } from "@/components/landing/trades-come-in";
import { YourServer } from "@/components/landing/your-server";
import { landingHead } from "@/lib/landing-head";

export const Route = createFileRoute("/")({
	head: landingHead,
	component: Landing,
});

function Landing() {
	return (
		<div className="overflow-x-clip">
			<LandingHeader />
			<main>
				<Hero />
				<TradesComeIn />
				<RulesFirst />
				<CandleScene />
				<HabitsScene />
				<StripScene />
				<ReviewPhones />
				<Markets />
				<YourServer />
				<Questions />
				<LastWord />
			</main>
			<LandingFooter />
		</div>
	);
}
