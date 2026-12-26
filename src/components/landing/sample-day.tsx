import { useId } from "react";
import { TraderNote } from "@/components/trader-note";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { cn } from "@/lib/utils";

/** Invented trades. Each risks $120, so the R and the total follow from the results. */
const SAMPLE_TRADES = [
	{
		time: "10:42",
		symbol: "XAUUSD",
		side: "Long",
		detail: "Range reclaim",
		r: "+1.8R",
		result: 216,
		note: "Waited for the close. The entry was where I planned it.",
	},
	{
		time: "13:05",
		symbol: "EURUSD",
		side: "Short",
		detail: "Chased",
		r: "-1.0R",
		result: -120,
		note: "Took it because the first one worked. It was not in the plan.",
	},
	{
		time: "15:30",
		symbol: "GBPUSD",
		side: "Long",
		detail: "Trend pullback",
		r: "+0.7R",
		result: 84,
		note: "Out at the first target, as written down this morning.",
	},
] as const;

const money = (value: number) =>
	`${value < 0 ? "-" : "+"}$${Math.abs(value).toFixed(2)}`;

const total = SAMPLE_TRADES.reduce((sum, { result }) => sum + result, 0);

/** One day as the Trades page shows it: the numbers in ink, the words in pen. */
export function SampleDay() {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId}>
			<div className="flex items-baseline justify-between gap-3 text-sm">
				<h2 id={headingId} className="font-medium">
					A day in the journal
				</h2>
				<p className="text-faint">Sample data</p>
			</div>
			<p className="mt-1 text-sm text-muted-foreground">
				{SAMPLE_TRADES.length} trades, {money(total)}
			</p>
			<ol className="mt-4 space-y-5">
				{SAMPLE_TRADES.map((trade) => (
					<li key={trade.time}>
						<div className="flex flex-wrap items-baseline gap-x-2.5 text-base">
							<span className="w-11 text-sm text-faint">{trade.time}</span>
							<span className="font-medium">{trade.symbol}</span>
							<span className="text-sm text-muted-foreground">
								{trade.side}
							</span>
							<span className="text-sm text-muted-foreground max-sm:hidden">
								{trade.detail}
							</span>
							<span className="ml-auto text-sm text-muted-foreground">
								{trade.r}
							</span>
							<span
								className={cn(
									"min-w-[4.75rem] text-right",
									METRIC_TONE_CLASS[toneOf(trade.result)],
								)}
							>
								{money(trade.result)}
							</span>
						</div>
						<TraderNote className="mt-1.5 w-fit sm:ml-[3.375rem]">
							{trade.note}
						</TraderNote>
					</li>
				))}
			</ol>
		</section>
	);
}
