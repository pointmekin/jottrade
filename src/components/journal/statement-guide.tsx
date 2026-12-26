import { ExternalLink, Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { STATEMENT_STEPS } from "./statement-guide-scenes";

const STEP_MS = 3_800;
const EXNESS_ACCOUNTS_URL = "https://my.exness.com/pa/trading/accounts";

const prefersReducedMotion = () =>
	window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Shows where the statement is on the Exness site. The steps play until the trader chooses one. */
export function StatementGuide() {
	const [index, setIndex] = useState(0);
	const [isPlaying, setIsPlaying] = useState(() => !prefersReducedMotion());
	useEffect(() => {
		if (!isPlaying) return;
		const timer = setInterval(
			() => setIndex((shown) => (shown + 1) % STATEMENT_STEPS.length),
			STEP_MS,
		);
		return () => clearInterval(timer);
	}, [isPlaying]);
	const { Scene, title } = STATEMENT_STEPS[index];
	return (
		<section aria-label="How to download the statement">
			<div className="grid gap-4 sm:grid-cols-[1.15fr_1fr]">
				<svg
					key={index}
					role="img"
					aria-label={title}
					viewBox="0 0 500 300"
					className="w-full self-start rounded-lg bg-background ring-1 ring-edge"
				>
					<Scene />
				</svg>
				<ol className="space-y-0.5">
					{STATEMENT_STEPS.map((item, step) => (
						<li key={item.title}>
							<button
								type="button"
								aria-current={step === index ? "step" : undefined}
								onClick={() => {
									setIndex(step);
									setIsPlaying(false);
								}}
								className={cn(
									"flex w-full gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150 pointer-coarse:py-2.5",
									step === index
										? "bg-field"
										: "text-muted-foreground hover:bg-hover hover:text-foreground",
								)}
							>
								<span className="tabular-nums">{step + 1}</span>
								<span>
									{item.title}
									{step === index && (
										<span className="block text-xs text-muted-foreground">
											{item.detail}
										</span>
									)}
								</span>
							</button>
						</li>
					))}
				</ol>
			</div>
			<div className="mt-3 flex flex-wrap items-center gap-2">
				<Button variant="outline" asChild>
					<a href={EXNESS_ACCOUNTS_URL} target="_blank" rel="noreferrer">
						Open My accounts at Exness
						<ExternalLink strokeWidth={1.5} />
					</a>
				</Button>
				<Button variant="ghost" onClick={() => setIsPlaying(!isPlaying)}>
					{isPlaying ? <Pause strokeWidth={1.5} /> : <Play strokeWidth={1.5} />}
					{isPlaying ? "Pause the steps" : "Play the steps"}
				</Button>
			</div>
		</section>
	);
}
