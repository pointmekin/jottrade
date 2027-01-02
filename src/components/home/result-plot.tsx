import { ResultSides } from "@/components/result-sides";
import {
	type AxisTick,
	axisTicks,
	type LinePoint,
	lineDayText,
	RESULT_STROKE,
	share,
} from "@/lib/result-line";
import { cn } from "@/lib/utils";
import type { Format } from "./result-tooltip";

const WIDTH = 1000;
const MAX_TICKS = 6;
const PLOT = {
	viewBox: `0 0 ${WIDTH} 100`,
	preserveAspectRatio: "none",
} as const;

const MONTH = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
});

const tickText = ({ day }: AxisTick) =>
	day.endsWith("-01")
		? MONTH.format(new Date(`${day}T00:00:00Z`))
		: lineDayText(day);

/** A step at each day: the result changes only when a trade closes. */
function linePath(points: LinePoint[], yOf: (value: number) => number) {
	return points
		.map((point, index) => {
			const x = (point.x * WIDTH).toFixed(1);
			const y = yOf(point.value).toFixed(2);
			return index === 0 ? `M${x} ${y}` : `H${x}V${y}`;
		})
		.join("");
}

export function LinePlot({
	points,
	yOf,
	base,
	shown,
	hasZero,
	other,
}: {
	points: LinePoint[];
	/** From the top, in percent. */
	yOf: (value: number) => number;
	base: number;
	shown: LinePoint | undefined;
	/** A result has a side of zero, so it has the colour of that side. A balance has none. */
	hasZero: boolean;
	/** A second line to compare with. It is dashed and neutral. */
	other?: LinePoint[];
}) {
	const line = linePath(points, yOf);
	return (
		<div className="relative h-52 md:h-58">
			<svg
				aria-hidden="true"
				{...PLOT}
				className="absolute inset-0 size-full overflow-visible"
			>
				{hasZero && <ResultSides line={line} zero={yOf(0)} width={WIDTH} />}
				{other && (
					<path
						d={linePath(other, yOf)}
						stroke="var(--foreground)"
						strokeDasharray="3 3"
						{...RESULT_STROKE}
					/>
				)}
				{!hasZero && (
					<path d={line} stroke="var(--foreground)" {...RESULT_STROKE} />
				)}
				<line
					x1="0"
					x2={WIDTH}
					y1={yOf(base)}
					y2={yOf(base)}
					stroke="var(--pressed)"
					vectorEffect="non-scaling-stroke"
				/>
			</svg>
			{shown && (
				<span
					aria-hidden
					className="absolute -mt-[3.5px] -ml-[3.5px] size-[7px] rounded-full bg-foreground"
					style={{ left: share(shown.x), top: `${yOf(shown.value)}%` }}
				/>
			)}
		</div>
	);
}

/** One tick for each day with something that the trader wrote. */
export function NoteTicks({ points }: { points: LinePoint[] }) {
	const noted = points.filter((point) => point.noteCount > 0);
	return (
		<div className="relative mt-2 h-4 text-xs text-muted-foreground">
			{noted.length === 0 && "No notes in these days"}
			{noted.map((point) => (
				<span
					key={point.day}
					aria-hidden
					className="absolute top-0.5 -ml-px h-2.5 w-0.5 rounded-full bg-pen"
					style={{ left: share(point.x) }}
				/>
			))}
		</div>
	);
}

/** The fall from the last peak, as steps below a line. */
export function DropPlot({
	points,
	deepest,
	format,
}: {
	points: LinePoint[];
	deepest: number;
	format: Format;
}) {
	const steps = points.map((point) => {
		const y = ((point.drop / (deepest || 1)) * 100).toFixed(2);
		return `H${(point.x * WIDTH).toFixed(1)}V${y}`;
	});
	return (
		<div className="mt-2.5">
			<div className="relative h-10">
				<svg
					aria-hidden="true"
					{...PLOT}
					className="absolute inset-0 size-full"
				>
					<path
						d={`M0 0${steps.join("")}V0Z`}
						fill="var(--faint)"
						opacity=".4"
					/>
				</svg>
			</div>
			<p className="mt-0.5 text-xs text-muted-foreground">
				{deepest === 0
					? "No drop from a peak"
					: `Drop from peak, deepest ${format(-deepest, true)}`}
			</p>
		</div>
	);
}

export function TimeAxis({ points }: { points: LinePoint[] }) {
	return (
		<div aria-hidden className="relative mt-1.5 h-4 text-xs text-faint">
			{axisTicks(points, MAX_TICKS).map((tick) => (
				<span
					key={tick.day}
					className={cn(
						"absolute whitespace-nowrap",
						tick.x > 0.93 && "-translate-x-full",
					)}
					style={{ left: share(tick.x) }}
				>
					{tickText(tick)}
				</span>
			))}
		</div>
	);
}
