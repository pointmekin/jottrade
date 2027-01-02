import type { BarScale } from "@/lib/bar-scale";
import { cn } from "@/lib/utils";

function fillOf(value: number, isHollow: boolean) {
	if (!isHollow) return value < 0 ? "bg-destructive" : "bg-success";
	return value < 0
		? "border border-destructive bg-destructive-wash"
		: "border border-success bg-success-wash";
}

/** One result as a bar from the zero line: a win to the right, a loss to the left. */
export function ResultBar({
	value,
	scale,
	isThick = false,
	isHollow = false,
}: {
	value: number;
	scale: BarScale;
	/** For a table where the bar is the first thing to read. */
	isThick?: boolean;
	/** The bar stands on few trades. */
	isHollow?: boolean;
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
					"absolute",
					isThick ? "inset-y-0 rounded-xs" : "top-1 h-1",
					fillOf(value, isHollow),
				)}
				style={{
					left: `${value < 0 ? zero - width : zero}%`,
					width: `${width}%`,
				}}
			/>
		</span>
	);
}
