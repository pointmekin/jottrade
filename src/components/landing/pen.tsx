import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

const STROKES = {
	underline: {
		viewBox: "0 0 300 24",
		path: "M4 15C52 7 118 5 172 8c44 2 84 3 122 1-52 1-104 5-150 12",
	},
	circle: {
		viewBox: "0 0 300 80",
		path: "M196 7C120-2 22 8 9 36c-12 27 74 39 152 37 74-2 132-14 131-38C291 12 206 2 118 10",
	},
	tick: { viewBox: "0 0 40 34", path: "M4 18c4 3 8 8 11 13C20 19 28 9 37 3" },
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
	const { viewBox, path } = STROKES[shape];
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
				vectorEffect="non-scaling-stroke"
				className={cn("pen-stroke", isNow && "pen-stroke-now")}
			/>
		</svg>
	);
}
