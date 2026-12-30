import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

const STROKES = {
	underline: {
		viewBox: "0 0 300 10.6",
		path: "M4 6.6C52 3.1 118 2.2 172 3.5c44 .9 84 1.3 122 .4-52 .5-104 2.2-150 5.3",
		scalesWithBox: true,
	},
	circle: {
		viewBox: "0 0 300 80",
		path: "M196 7C120-2 22 8 9 36c-12 27 74 39 152 37 74-2 132-14 131-38C291 12 206 2 118 10",
		scalesWithBox: false,
	},
	tick: {
		viewBox: "0 0 40 34",
		path: "M4 18c4 3 8 8 11 13C20 19 28 9 37 3",
		scalesWithBox: false,
	},
} as const;

/** A mark of the pen. It draws itself with the part of the scene that `style` names, or at once with `isNow`. */
export function PenStroke({
	shape,
	width = 3,
	isNow,
	className,
	style,
}: {
	shape: keyof typeof STROKES;
	width?: number;
	isNow?: boolean;
	className?: string;
	style?: CSSProperties;
}) {
	const { viewBox, path, scalesWithBox } = STROKES[shape];
	return (
		<svg
			aria-hidden="true"
			viewBox={viewBox}
			preserveAspectRatio="none"
			className={cn(
				"pointer-events-none overflow-visible",
				!isNow && "scene-part",
				className,
			)}
			style={style}
		>
			<path
				d={path}
				pathLength={1}
				strokeWidth={width}
				// A non-scaling stroke measures its dashes in screen pixels, so a box
				// wider than the viewBox shows only a part of the line.
				vectorEffect={scalesWithBox ? undefined : "non-scaling-stroke"}
				className={cn("pen-stroke", isNow && "pen-stroke-now")}
			/>
		</svg>
	);
}
