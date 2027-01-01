import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { WIDTH } from "./scene";

const QUESTIONS = [
	{
		asks: "What does it cost?",
		answer:
			"Nothing. JotTrade is free and open source, and there is no paid plan.",
	},
	{
		asks: "Which brokers work with it?",
		answer:
			"Exness and Binance USDⓈ-M Futures sync every day. You can also import files from Exness, MetaTrader 5 and Interactive Brokers. With any other broker, import a CSV file and match its columns one time, or log trades by hand.",
	},
	{
		asks: "Can JotTrade trade on my account?",
		answer: "No. It asks for a read-only key, which cannot place orders.",
	},
	{
		asks: "Do I have to write about every trade?",
		answer:
			"No. Notes are optional, and one line is enough. Catch up shows you the trades you have not reviewed, a few at a time.",
	},
	{
		asks: "Will it tell me what to trade?",
		answer:
			"No. It gives no signals and no advice. It shows the results of your own trades and the notes you wrote.",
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
					Questions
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
