import { useActivePoint } from "@/hooks/use-active-point";
import {
	deepestDrop,
	type LinePoint,
	lineDayText,
	pointAt,
	share,
} from "@/lib/result-line";
import { DropPlot, LinePlot, NoteTicks, TimeAxis } from "./result-plot";
import { type Format, PointTooltip } from "./result-tooltip";

/** Two labels closer than this, in percent of the height, touch each other. */
const MIN_LABEL_GAP = 9;

function valueText(point: LinePoint, format: Format) {
	const day = `${lineDayText(point.day)}: ${format(point.value, false)}, ${format(point.change, true)} that day`;
	return point.firstNote ? `${day}. ${point.firstNote}` : day;
}

/** One line for the chosen days, with the notes and the drop on the same time axis. */
export function ResultChart({
	label,
	points,
	format,
	axisFormat,
	hasZero,
	isNotesOn = false,
	isDropOn = false,
	other,
}: {
	label: string;
	points: LinePoint[];
	format: Format;
	axisFormat: Format;
	/** A result is about zero. A balance is not, so its axis starts at its lowest step. */
	hasZero: boolean;
	isNotesOn?: boolean;
	isDropOn?: boolean;
	/** A second line for the same days. */
	other?: { name: string; points: LinePoint[] };
}) {
	const { index, last, handlers } = useActivePoint(points, pointAt);
	const values = [...points, ...(other?.points ?? [])].map(
		(point) => point.value,
	);
	if (hasZero) values.push(0);
	const top = Math.max(...values);
	const bottom = Math.min(...values);
	const base = hasZero ? 0 : bottom;
	const yOf = (value: number) => ((top - value) / (top - bottom || 1)) * 100;
	const shown = index === null ? undefined : points[index];
	const read = index ?? last;
	const otherRead = other && {
		name: other.name,
		value: other.points[read].value,
	};
	const readText = valueText(points[read], format);
	// A highest step close to zero would cover the zero label, so the lowest step gets the label.
	const isTopAtBase = yOf(base) < MIN_LABEL_GAP;
	const labels = [...new Set(isTopAtBase ? [base, bottom] : [top, base])];

	return (
		<div className="flex">
			<div className="min-w-0 flex-1">
				<div
					role="slider"
					tabIndex={0}
					aria-label={`${label} by day. Arrow keys to read each day`}
					aria-valuemin={0}
					aria-valuemax={last}
					aria-valuenow={index ?? last}
					aria-valuetext={
						otherRead
							? `${readText}. ${otherRead.name}: ${format(otherRead.value, false)}`
							: readText
					}
					className="relative touch-pan-y rounded-sm"
					{...handlers}
				>
					<LinePlot
						points={points}
						yOf={yOf}
						base={base}
						shown={shown}
						hasZero={hasZero}
						other={other?.points}
					/>
					{isNotesOn && <NoteTicks points={points} />}
					{isDropOn && (
						<DropPlot
							points={points}
							deepest={deepestDrop(points)}
							format={format}
						/>
					)}
					{shown && (
						<>
							<span
								aria-hidden
								className="pointer-events-none absolute inset-y-0 w-px bg-edge"
								style={{ left: share(shown.x) }}
							/>
							<PointTooltip point={shown} format={format} other={otherRead} />
						</>
					)}
				</div>
				<TimeAxis points={points} />
			</div>
			<div
				aria-hidden
				className="relative h-52 w-15 shrink-0 text-xs text-faint md:h-58"
			>
				{labels.map((value) => (
					<span
						key={value}
						className="absolute right-0 -translate-y-1/2"
						style={{ top: `${yOf(value)}%` }}
					>
						{value === 0 ? "0" : axisFormat(value, hasZero)}
					</span>
				))}
			</div>
		</div>
	);
}
