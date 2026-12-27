import { createFileRoute, Link } from "@tanstack/react-router";
import { BrandLink } from "@/components/brand-link";
import { SampleDay } from "@/components/landing/sample-day";
import { Button } from "@/components/ui/button";
import { useServerSetup } from "@/hooks/use-server-setup";

export const Route = createFileRoute("/")({ component: Landing });

/** Only what the app does today. */
const PARTS = [
	{
		title: "Your trades come in",
		text: "Connect Exness or Binance USDⓈ-M Futures with a read-only key, import an MT4 or MT5 CSV file from Exness, or log a trade by hand.",
	},
	{
		title: "Your rules speak first",
		text: "Before you log a trade, you see what it does to your own limits: risk, trades in a day, daily loss. It never blocks you. It asks why.",
	},
	{
		title: "Your habits add up",
		text: "Mark a chased entry or a moved stop with one press. Insights shows what those trades came to.",
	},
	{
		title: "Your next promise",
		text: "Close a day or a week with one thing to do better. The next review asks if you kept it.",
	},
];

function Landing() {
	const isSignUpClosed = useServerSetup()?.signUp === false;
	return (
		<div className="mx-auto flex min-h-dvh max-w-[68rem] flex-col px-4 md:px-7">
			<header className="flex items-center justify-between gap-3 pt-2">
				<BrandLink />
				<Button asChild variant="ghost">
					<Link to="/sign-in">Sign in</Link>
				</Button>
			</header>
			<main className="flex-1 pt-[clamp(3rem,10vh,7rem)] pb-14">
				<div className="grid items-start gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
					<div>
						<h1 className="text-balance text-[clamp(2rem,5.2vw,3.25rem)] font-medium leading-[1.08] tracking-[-0.025em]">
							The numbers are ink.{" "}
							<span className="text-pen">Your words are pen.</span>
						</h1>
						<p className="mt-5 max-w-md text-lg/6 text-muted-foreground">
							JotTrade is a trading journal. It keeps each result next to what
							you thought when you took the trade.
						</p>
						<Button asChild size="lg" className="mt-7">
							{isSignUpClosed ? (
								<Link to="/sign-in">Sign in to your journal</Link>
							) : (
								<Link to="/sign-up">Start a journal</Link>
							)}
						</Button>
					</div>
					<SampleDay />
				</div>
				<div className="mt-20 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
					{PARTS.map(({ title, text }) => (
						<section key={title}>
							<h2 className="text-base font-medium">{title}</h2>
							<p className="mt-1 text-base text-muted-foreground">{text}</p>
						</section>
					))}
				</div>
			</main>
		</div>
	);
}
