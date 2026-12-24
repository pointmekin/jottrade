import { type LinePoint, lineDayText, share } from "@/lib/result-line";
import { plural } from "@/lib/risk-rule-format";

export type Format = (value: number, signed: boolean) => string;

const FLIP_FROM = 0.5;
const WIDTH_REM = 12;

export function PointTooltip({
	point,
	format,
}: {
	point: LinePoint;
	format: Format;
}) {
	return (
		<div
			aria-hidden
			className="pointer-events-none absolute top-0 z-10 space-y-0.5 rounded-md border bg-popover p-2.5 text-sm shadow-md"
			// Beside the day, and never outside the chart on a narrow screen.
			style={{
				left:
					point.x > FLIP_FROM
						? `max(0px, ${share(point.x)} - ${WIDTH_REM + 0.5}rem)`
						: `min(${share(point.x)} + 0.5rem, 100% - ${WIDTH_REM}rem)`,
				width: `${WIDTH_REM}rem`,
			}}
		>
			<p className="flex justify-between gap-3">
				<span className="text-muted-foreground">{lineDayText(point.day)}</span>
				<span>{format(point.value, false)}</span>
			</p>
			<p className="text-muted-foreground">
				{`${format(point.change, true)} that day`}
			</p>
			{point.firstNote && (
				<p className="line-clamp-3 break-words text-pen">{point.firstNote}</p>
			)}
			{point.noteCount > 1 && (
				<p className="text-xs text-muted-foreground">
					{plural(point.noteCount - 1, "more note")}
				</p>
			)}
		</div>
	);
}
