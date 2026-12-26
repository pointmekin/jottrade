import { barHeights, CatchUpAnswer } from "@/lib/catch-up";
import { cn } from "@/lib/utils";

export type StripBar = {
	id: number;
	result: number;
	answer?: CatchUpAnswer;
	isNow?: boolean;
	hasNote?: boolean;
};

const SIZE = {
	small: { half: 12, bar: "w-1.5", dot: "size-1", row: "h-[30px] gap-1" },
	large: { half: 26, bar: "w-4", dot: "size-1.5", row: "h-16 gap-2" },
};

function barClass({ answer, isNow }: StripBar) {
	if (isNow) return "bg-foreground";
	if (answer === CatchUpAnswer.Reviewed) return "bg-muted-foreground";
	if (answer === CatchUpAnswer.Later) return "inset-ring inset-ring-input";
	return "bg-input opacity-60";
}

/** One bar for each trade, up for a win and down for a loss. A pen dot is a note. */
export function ResultStrip({
	bars,
	size = "small",
	className,
}: {
	bars: StripBar[];
	size?: keyof typeof SIZE;
	className?: string;
}) {
	const { half, bar, dot, row } = SIZE[size];
	const heights = barHeights(bars.map(({ result }) => result));
	return (
		<span aria-hidden="true" className={cn("flex", row, className)}>
			{bars.map((one, index) => {
				const height = Math.round(heights[index] * half);
				return (
					<span key={one.id} className={cn("relative block", bar)}>
						<span
							className={cn("absolute inset-x-0 rounded-[1px]", barClass(one))}
							style={{ height, top: one.result >= 0 ? half - height : half }}
						/>
						{one.hasNote && (
							<span
								className={cn(
									"absolute bottom-0 left-1/2 -translate-x-1/2 rounded-full bg-pen",
									dot,
								)}
							/>
						)}
					</span>
				);
			})}
		</span>
	);
}
