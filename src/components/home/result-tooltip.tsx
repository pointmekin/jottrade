import type { ReactNode } from "react";
import { type LinePoint, lineDayText, share } from "@/lib/result-line";
import { plural } from "@/lib/risk-rule-format";

export type Format = (value: number, signed: boolean) => string;

const FLIP_FROM = 0.5;
const WIDTH_REM = 12;

/** The box beside a point of a chart. The chart gives the same text to a screen reader. */
export function ChartTooltip({
	x,
	children,
}: {
	/** From 0 to 1 on the time axis. */
	x: number;
	children: ReactNode;
}) {
	return (
		<div
			aria-hidden
			className="pointer-events-none absolute top-0 z-10 space-y-0.5 rounded-md border bg-popover p-2.5 text-sm shadow-md"
			// Beside the point, and never outside the chart on a narrow screen.
			style={{
				left:
					x > FLIP_FROM
						? `max(0px, ${share(x)} - ${WIDTH_REM + 0.5}rem)`
						: `min(${share(x)} + 0.5rem, 100% - ${WIDTH_REM}rem)`,
				width: `${WIDTH_REM}rem`,
			}}
		>
			{children}
		</div>
	);
}

export function PointTooltip({
	point,
	format,
	other,
}: {
	point: LinePoint;
	format: Format;
	/** The same day on the second line. */
	other?: { name: string; value: number };
}) {
	return (
		<ChartTooltip x={point.x}>
			<p className="flex justify-between gap-3">
				<span className="text-muted-foreground">{lineDayText(point.day)}</span>
				<span>{format(point.value, false)}</span>
			</p>
			<p className="text-muted-foreground">
				{`${format(point.change, true)} that day`}
			</p>
			{other && (
				<p className="flex justify-between gap-3">
					<span className="text-muted-foreground">{other.name}</span>
					<span>{format(other.value, false)}</span>
				</p>
			)}
			{point.firstNote && (
				<p className="line-clamp-3 break-words text-pen">{point.firstNote}</p>
			)}
			{point.noteCount > 1 && (
				<p className="text-xs text-muted-foreground">
					{plural(point.noteCount - 1, "more note")}
				</p>
			)}
		</ChartTooltip>
	);
}
