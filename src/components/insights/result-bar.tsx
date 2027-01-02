import type { BarScale } from "@/lib/bar-scale";
import { cn } from "@/lib/utils";

/** One result as a bar from the zero line: a win to the right, a loss to the left. */
export function ResultBar({
	value,
	scale,
}: {
	value: number;
	scale: BarScale;
}) {
	const span = scale.max - scale.min || 1;
	const zero = (-scale.min / span) * 100;
	const width = (Math.abs(value) / span) * 100;
	return (
		<span aria-hidden className="relative block h-3">
			<span
				className="absolute inset-y-0 w-px bg-edge"
				style={{ left: `${zero}%` }}
			/>
			<span
				className={cn(
					"absolute top-1 h-1",
					value < 0 ? "bg-destructive" : "bg-success",
				)}
				style={{
					left: `${value < 0 ? zero - width : zero}%`,
					width: `${width}%`,
				}}
			/>
		</span>
	);
}
