import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { WIDTH } from "./scene";

const QUESTIONS = [
	{
		asks: "What does it cost?",
		answer:
			"Nothing. JotTrade is free software, and there is no paid plan. All of it is in the version you get.",
	},
	{
		asks: "Which brokers work with it?",
		answer:
			"Exness and Binance USDⓈ-M Futures sync by themselves. You can also import an Exness account statement (PDF) or its trade history (CSV). With any other broker, you log trades by hand.",
	},
	{
		asks: "Can JotTrade trade on my account?",
		answer:
			"No. It only reads. It asks for a read-only key, and it has no button that sends an order.",
	},
	{
		asks: "Do I have to write about every trade?",
		answer:
			"No. One press marks a mistake, and one line is enough for a note. Catch up brings back the trades you have not looked at, a few at a time.",
	},
	{
		asks: "Will it tell me what to trade?",
		answer:
			"No signals and no advice. It shows what your own trades did, and what you wrote about them.",
	},
];

export function Questions() {
	return (
		<section className="py-24 lg:py-32">
			<div
				className={cn(
					WIDTH,
					"grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]",
				)}
			>
				<h2 className="text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1.02] font-medium tracking-[-0.04em]">
					Before you ask
				</h2>
				<div className="divide-y">
					{QUESTIONS.map(({ asks, answer }) => (
						<details key={asks} className="group py-1">
							<summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-md py-4 text-[1.1875rem] leading-6 font-medium [&::-webkit-details-marker]:hidden">
								{asks}
								<Plus
									aria-hidden
									strokeWidth={1.5}
									className="size-5 shrink-0 text-muted-foreground transition-transform duration-250 ease-smooth group-open:rotate-45"
								/>
							</summary>
							<p className="max-w-[38rem] pb-5 text-lg/6 text-muted-foreground">
								{answer}
							</p>
						</details>
					))}
				</div>
			</div>
		</section>
	);
}
