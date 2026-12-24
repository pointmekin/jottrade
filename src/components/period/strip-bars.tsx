import type { DailyResults } from "@/lib/calendar-days";
import { type DayRange, rangeLength, rangePosition } from "@/lib/period-strip";

const HEIGHT = 40;
const BASE = HEIGHT / 2;
const TALLEST = 19;
/** The smallest result still shows as a line. */
const SHORTEST = 1;
const BAR_WIDTH = 0.64;

function barPaths(results: DailyResults, days: DayRange) {
	const bars = Object.entries(results).filter(
		([day, { netPnl }]) => netPnl && day >= days.from && day <= days.to,
	);
	const largest = Math.max(
		...bars.map(([, { netPnl }]) => Math.abs(netPnl ?? 0)),
	);
	const length = rangeLength(days);
	const paths = { up: "", down: "" };
	for (const [day, { netPnl }] of bars) {
		const value = netPnl ?? 0;
		const height = Math.max((Math.abs(value) / largest) * TALLEST, SHORTEST);
		const { start } = rangePosition({ from: day, to: day }, days);
		const x = (start * length + (1 - BAR_WIDTH) / 2).toFixed(2);
		const bar = `M${x} ${BASE}h${BAR_WIDTH}v${(value > 0 ? -height : height).toFixed(2)}h-${BAR_WIDTH}z`;
		paths[value > 0 ? "up" : "down"] += bar;
	}
	return paths;
}

/** One bar per day with a result, to one scale from zero. */
export function StripBars({
	results,
	days,
}: {
	results: DailyResults;
	days: DayRange;
}) {
	const length = rangeLength(days);
	const { up, down } = barPaths(results, days);
	return (
		<svg
			viewBox={`0 0 ${length} ${HEIGHT}`}
			preserveAspectRatio="none"
			aria-hidden="true"
			className="absolute inset-0 size-full"
		>
			<line
				x1="0"
				x2={length}
				y1={BASE}
				y2={BASE}
				vectorEffect="non-scaling-stroke"
				className="stroke-border"
			/>
			<path d={up} className="fill-muted-foreground" />
			<path d={down} className="fill-input" />
		</svg>
	);
}
