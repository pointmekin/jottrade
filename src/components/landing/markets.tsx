import type { CSSProperties } from "react";
import { ScrollPart, useScrollProgress } from "@/hooks/use-scroll-progress";
import { cn } from "@/lib/utils";
import { WIDTH } from "./scene";

const LINES = [
	{ words: ["Gold", "Forex", "Indices", "Crypto"], from: "4%", to: "-38%" },
	{ words: ["Futures", "Stocks", "Silver", "Oil"], from: "-46%", to: "-2%" },
];

const FACTS = [
	{
		title: "Several accounts",
		text: "Keep real, demo and prop accounts apart, each with its own rules and currency. View one, or all accounts in the same currency.",
	},
	{
		title: "Prop challenges",
		text: "Set the daily and the overall loss limit. Home shows how much you can still lose before you reach each one.",
	},
	{
		title: "Fees and deposits",
		text: "Your balance includes fees, swaps, partial closes, deposits and withdrawals.",
	},
];

/** The markets move past each other with the scroll. */
export function Markets() {
	const scene = useScrollProgress<HTMLElement>(ScrollPart.Enter);
	return (
		<section ref={scene} className="scene overflow-x-clip py-24 lg:py-32">
			<h2 className="sr-only">Every market you trade</h2>
			<p className="sr-only">
				Gold, forex, indices, crypto, futures, stocks, silver and oil.
			</p>
			<div aria-hidden className="space-y-1 select-none">
				{LINES.map(({ words, from, to }) => (
					<p
						key={words[0]}
						className="flex w-max gap-[0.35em] text-[clamp(4rem,13vw,11.5rem)] leading-none font-medium tracking-[-0.05em] [transform:translateX(calc(var(--start)+(var(--end)-var(--start))*var(--p)))]"
						style={{ "--start": from, "--end": to } as CSSProperties}
					>
						{[...words, ...words].map((word, index) => (
							<span
								key={`${word}${index < words.length}`}
								className={cn(index % 2 === 1 && "text-faint")}
							>
								{word}
							</span>
						))}
					</p>
				))}
			</div>
			<dl className={cn(WIDTH, "mt-16 grid gap-x-14 gap-y-8 md:grid-cols-3")}>
				{FACTS.map(({ title, text }) => (
					<div key={title}>
						<dt className="text-[1.375rem] leading-7 font-medium tracking-[-0.02em]">
							{title}
						</dt>
						<dd className="mt-2 text-lg/6 text-muted-foreground">{text}</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
