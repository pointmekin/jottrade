import type { LimitLeft } from "@/lib/today-text";
import { cn } from "@/lib/utils";

/** With more trades than this, the steps are too small to count. */
const MAX_STEPS = 12;

const percent = (part: number) => `${(part * 100).toFixed(1)}%`;

function Steps({ count, used }: { count: number; used: number }) {
	const filled = Math.round(used * count);
	return Array.from({ length: count }, (_, index) => index).map((step) => (
		<span
			key={step}
			className={cn(
				"flex-1 rounded-full",
				step < filled ? "bg-muted-foreground" : "bg-pressed",
			)}
		/>
	));
}

/** How much of one limit is used, and what is left. Neutral, because a limit is not a result. */
export function LimitMeter({ name, left, used, steps }: LimitLeft) {
	const hasSteps = steps !== undefined && steps <= MAX_STEPS;
	return (
		<div>
			<p className="flex justify-between gap-3 text-sm">
				<span className="text-muted-foreground">{name}</span>{" "}
				<span className="shrink-0">{left}</span>
			</p>
			<div aria-hidden className="mt-1.5 flex h-1.5 gap-1">
				{hasSteps ? (
					<Steps count={steps} used={used} />
				) : (
					<span className="flex-1 overflow-hidden rounded-full bg-pressed">
						<span
							className="block h-full bg-muted-foreground"
							style={{ width: percent(used) }}
						/>
					</span>
				)}
			</div>
		</div>
	);
}
