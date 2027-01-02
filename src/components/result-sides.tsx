import { useId } from "react";
import { RESULT_STROKE } from "@/lib/result-line";

/** In the units of the plot. A part of the line that lies on zero then has one colour, not half of each. */
const ON_ZERO = 0.5;
const OUTSIDE = 10;

/** A result line and the area to zero, green above zero and red below it. The plot is 100 high. */
export function ResultSides({
	line,
	zero,
	width,
	start = 0,
}: {
	line: string;
	zero: number;
	width: number;
	/** Where the line begins. */
	start?: number;
}) {
	const id = useId();
	const edge = zero + ON_ZERO;
	const sides = [
		{ name: "success", y: -OUTSIDE, height: edge + OUTSIDE },
		{ name: "destructive", y: edge, height: 100 + OUTSIDE - edge },
	];
	return sides.map(({ name, y, height }) => (
		<g key={name} clipPath={`url(#${id}-${name})`}>
			<clipPath id={`${id}-${name}`}>
				<rect
					x={-OUTSIDE}
					y={y}
					width={width + 2 * OUTSIDE}
					height={Math.max(0, height)}
				/>
			</clipPath>
			<path d={`${line}V${zero}H${start}Z`} fill={`var(--${name}-wash)`} />
			<path d={line} stroke={`var(--${name})`} {...RESULT_STROKE} />
		</g>
	));
}
