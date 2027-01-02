import { ChartTooltip } from "@/components/home/result-tooltip";
import { useActivePoint } from "@/hooks/use-active-point";
import { nearestPoint, type PlottedPoint } from "@/lib/figure-over-time";
import { MetricTone, toneOf } from "@/lib/metric";
import { share } from "@/lib/result-line";
import { cn } from "@/lib/utils";

const WIDTH = 1000;
/** Two labels closer than this, in percent of the height, touch each other. */
const MIN_LABEL_GAP = 9;
const MAX_TICKS = 4;
/** Two day labels closer than this, as a part of the width, touch each other on a phone. */
const MIN_TICK_GAP = 0.22;

/** The points with a label on the axis. A gap in the months can put two of them close together. */
function tickPoints(points: FigurePlotPoint[]) {
	const every = Math.ceil(points.length / MAX_TICKS);
	const shown: FigurePlotPoint[] = [];
	for (const [place, point] of points.entries()) {
		const previous = shown.at(-1);
		const isFree = !previous || point.x - previous.x >= MIN_TICK_GAP;
		if (place % every === 0 && isFree) shown.push(point);
	}
	return shown;
}

export type FigurePlotPoint = PlottedPoint & {
	/** The days of the point, in full and for the axis. */
	name: string;
	tick: string;
	valueText: string;
	tradesText: string;
	isFew: boolean;
};

function edgeClass(x: number) {
	if (x < 0.07) return undefined;
	return x > 0.93 ? "-translate-x-full" : "-translate-x-1/2";
}

function dotClass({ value, isFew }: FigurePlotPoint, hasSides: boolean) {
	const tone = hasSides ? toneOf(value) : MetricTone.Neutral;
	if (tone === MetricTone.Positive)
		return cn("border-success", isFew ? "bg-card" : "bg-success");
	if (tone === MetricTone.Negative)
		return cn("border-destructive", isFew ? "bg-card" : "bg-destructive");
	return isFew ? "border-faint bg-card" : "border-foreground bg-foreground";
}

/** One dot for each week or month. A dashed line and a hollow dot mean few trades. */
export function FigurePlot({
	label,
	points,
	range,
	base,
	axisText,
	hasSides,
}: {
	label: string;
	points: FigurePlotPoint[];
	range: { min: number; max: number };
	/** The value with the grey line: zero, or 1 for the profit factor. */
	base: number;
	axisText: (value: number) => string;
	/** Above and below the grey line is a gain and a loss. */
	hasSides: boolean;
}) {
	const { index, last, handlers } = useActivePoint(points, nearestPoint);
	const yOf = (value: number) =>
		((range.max - value) / (range.max - range.min || 1)) * 100;
	const shown = index === null ? undefined : points[index];
	const read = points[index ?? last];
	const labels = [base, range.max, range.min].filter(
		(value, place, all) =>
			place === 0 ||
			all
				.slice(0, place)
				.every((other) => Math.abs(yOf(value) - yOf(other)) >= MIN_LABEL_GAP),
	);
	return (
		<div className="flex gap-2">
			<div className="min-w-0 flex-1">
				<div
					role="slider"
					tabIndex={0}
					aria-label={`${label}. Arrow keys to read each point`}
					aria-valuemin={0}
					aria-valuemax={last}
					aria-valuenow={index ?? last}
					aria-valuetext={`${read.name}: ${read.valueText}, ${read.tradesText}`}
					className="relative h-52 touch-pan-y rounded-sm"
					{...handlers}
				>
					<svg
						aria-hidden="true"
						viewBox={`0 0 ${WIDTH} 100`}
						preserveAspectRatio="none"
						className="absolute inset-0 size-full overflow-visible"
					>
						<line
							x1="0"
							x2={WIDTH}
							y1={yOf(base)}
							y2={yOf(base)}
							stroke="var(--pressed)"
							vectorEffect="non-scaling-stroke"
						/>
						{points.map((point, place) => {
							const previous = points[place - 1];
							if (!previous || !point.followsPrevious) return null;
							const isFaded = point.isFew || previous.isFew;
							return (
								<line
									key={point.from}
									x1={previous.x * WIDTH}
									y1={yOf(previous.value)}
									x2={point.x * WIDTH}
									y2={yOf(point.value)}
									stroke={isFaded ? "var(--faint)" : "var(--foreground)"}
									strokeDasharray={isFaded ? "3 4" : undefined}
									strokeWidth="1.5"
									vectorEffect="non-scaling-stroke"
								/>
							);
						})}
					</svg>
					{shown && (
						<span
							aria-hidden
							className="pointer-events-none absolute inset-y-0 w-px bg-edge"
							style={{ left: share(shown.x) }}
						/>
					)}
					{points.map((point) => (
						<span
							key={point.from}
							aria-hidden
							className={cn(
								"absolute -mt-1 -ml-1 size-2 rounded-full border-[1.5px]",
								dotClass(point, hasSides),
								point === shown && "outline-2 outline-ring",
							)}
							style={{ left: share(point.x), top: `${yOf(point.value)}%` }}
						/>
					))}
					{shown && (
						<ChartTooltip x={shown.x}>
							<p className="flex justify-between gap-3">
								<span className="text-muted-foreground">{shown.name}</span>
								<span>{shown.valueText}</span>
							</p>
							<p className="text-muted-foreground">{shown.tradesText}</p>
						</ChartTooltip>
					)}
				</div>
				<div aria-hidden className="relative mt-2 h-4 text-xs text-faint">
					{tickPoints(points).map((point) => (
						<span
							key={point.from}
							className={cn("absolute whitespace-nowrap", edgeClass(point.x))}
							style={{ left: share(point.x) }}
						>
							{point.tick}
						</span>
					))}
				</div>
			</div>
			<div
				aria-hidden
				className="relative h-52 w-15 shrink-0 text-xs text-faint"
			>
				{labels.map((value) => (
					<span
						key={value}
						className="absolute right-0 -translate-y-1/2"
						style={{ top: `${yOf(value)}%` }}
					>
						{axisText(value)}
					</span>
				))}
			</div>
		</div>
	);
}
