import { InsightSection } from "@/components/insights/insight-section";
import { NoR } from "@/components/insights/no-r";
import type { SpreadBar } from "@/lib/insight-groups";
import { rCoverage } from "@/lib/insight-text";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";

const CHART_HEIGHT = 96;

const rLabel = (r: number) => (r > 0 ? `+${r}R` : `${r}R`);

function barName(bars: SpreadBar[], index: number) {
	const { r } = bars[index];
	if (index === 0) return `${rLabel(r)} or worse`;
	if (index === bars.length - 1) return `${rLabel(r)} or better`;
	return `About ${rLabel(r)}`;
}

function barColor(r: number) {
	if (r === 0) return "bg-edge";
	return r < 0 ? "bg-destructive/75" : "bg-success/75";
}

/** How many trades ended at each R, in steps of 0.5R. */
export function SpreadChart({
	bars,
	closedTrades,
}: {
	bars: SpreadBar[];
	closedTrades: number;
}) {
	const withR = bars.reduce((total, bar) => total + bar.count, 0);
	const most = Math.max(...bars.map((bar) => bar.count), 1);
	return (
		<InsightSection
			title="Spread of results"
			detail={rCoverage("Trades by R", withR, closedTrades)}
		>
			{withR === 0 ? (
				<NoR />
			) : (
				<ul className="flex items-end gap-0.5 pt-1">
					{bars.map((bar, index) => (
						<li key={bar.r} className="min-w-0 flex-1 text-center">
							<span className="sr-only">
								{`${barName(bars, index)}: ${plural(bar.count, "trade")}`}
							</span>
							<span
								aria-hidden
								title={barName(bars, index)}
								className="flex flex-col justify-end border-b border-edge"
								style={{ height: CHART_HEIGHT + 18 }}
							>
								<span className="text-xs text-muted-foreground">
									{bar.count || ""}
								</span>
								<span
									className={cn("rounded-t-xs", barColor(bar.r))}
									style={{ height: (bar.count / most) * CHART_HEIGHT }}
								/>
							</span>
							<span
								aria-hidden
								className="block h-5 pt-1 text-[11px] whitespace-nowrap text-faint"
							>
								{Number.isInteger(bar.r) && rLabel(bar.r)}
							</span>
						</li>
					))}
				</ul>
			)}
		</InsightSection>
	);
}
