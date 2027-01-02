import { ResultBar } from "@/components/insights/result-bar";
import { scaleOf } from "@/lib/bar-scale";

/** The average win and the average loss as money, from one zero line. */
export function WinLossBars({
	won,
	lost,
	format,
}: {
	won: number | null;
	/** Below zero. */
	lost: number | null;
	format: (value: number) => string;
}) {
	const sides = [won, lost].filter((value) => value !== null);
	const scale = scaleOf(sides);
	return sides.map((value) => (
		<span
			key={value < 0 ? "lost" : "won"}
			className="flex items-center gap-3 text-base font-normal"
		>
			<span className="min-w-0 flex-1">
				<ResultBar value={value} scale={scale} isThick />
			</span>
			<span className="min-w-20 text-right">{format(value)}</span>
		</span>
	));
}
