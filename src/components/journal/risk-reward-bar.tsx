import { rText } from "@/lib/trade-story";
import { cn } from "@/lib/utils";

/** Below this part of the width, two names touch. */
const CLOSE_PERCENT = 22;

/** The plan as a line from the stop (-1R) to the target, and the result as a bar from the entry (0R). */
export function RiskRewardBar({
	reward,
	result,
}: {
	reward: number | null;
	result: number | null;
}) {
	const low = Math.min(-1, result ?? -1);
	const high = Math.max(reward ?? 1, result ?? 0);
	const percent = (r: number) => ((r - low) / (high - low)) * 100;
	const marks = [
		{ name: "Stop", r: -1 },
		{ name: "Entry", r: 0 },
		...(reward === null ? [] : [{ name: "Target", r: reward }]),
	].filter(
		({ name, r }, _, all) =>
			name !== "Entry" ||
			all.every(
				(other) =>
					other.name === name ||
					Math.abs(percent(other.r) - percent(r)) > CLOSE_PERCENT,
			),
	);
	const anchor = (at: number) => {
		if (at < 10) return "";
		return at > 90
			? "-translate-x-full text-right"
			: "-translate-x-1/2 text-center";
	};
	return (
		<div aria-hidden="true" className="text-sm">
			<div className="relative h-3">
				<div className="absolute inset-0 rounded-sm bg-pressed" />
				{result !== null && (
					<div
						className={cn(
							"absolute inset-y-0 rounded-sm",
							result < 0 ? "bg-destructive" : "bg-success",
						)}
						style={{
							left: `${percent(Math.min(0, result))}%`,
							width: `${percent(Math.max(0, result)) - percent(Math.min(0, result))}%`,
						}}
					/>
				)}
				{[-1, 0, ...(reward === null ? [] : [reward])].map((r) => (
					<div
						key={r}
						className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-foreground/60"
						style={{ left: `${percent(r)}%` }}
					/>
				))}
			</div>
			<div className="relative mt-2 h-10">
				{marks.map(({ name, r }) => (
					<p
						key={name}
						className={cn("absolute whitespace-nowrap", anchor(percent(r)))}
						style={{ left: `${percent(r)}%` }}
					>
						<span className="block">{name}</span>
						<span className="block text-muted-foreground">
							{r === 0 ? "0R" : rText(r)}
						</span>
					</p>
				))}
			</div>
		</div>
	);
}
