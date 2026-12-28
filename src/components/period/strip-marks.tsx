import {
	type DayRange,
	monthTicks,
	percent,
	rangePosition,
} from "@/lib/period-strip";
import { cn } from "@/lib/utils";

/** The months under the bars. */
export function MonthLabels({ days }: { days: DayRange }) {
	return (
		<div className="@container pointer-events-none absolute inset-x-0 bottom-0 h-3">
			{monthTicks(days).map(({ day, label, position }, index) => (
				<span
					key={day}
					className={cn(
						"absolute bottom-0 text-[11px] leading-3 whitespace-nowrap text-faint",
						// A label with a year needs twice the room.
						index % 2 && label.length > 3 && "@max-[24rem]:hidden",
					)}
					style={{ left: percent(position) }}
				>
					{label}
				</span>
			))}
		</div>
	);
}

/** The chosen days, between two handles. */
export function Selection({
	range,
	days,
}: {
	range: DayRange;
	days: DayRange;
}) {
	const { start, end } = rangePosition(range, days);
	const veil = "pointer-events-none absolute inset-y-0 bg-background/68";
	const handle =
		"pointer-events-none absolute inset-y-1.5 w-px -translate-x-1/2 bg-muted-foreground group-hover/strip:bg-foreground after:absolute after:top-1/2 after:-left-0.5 after:h-3 after:w-[5px] after:-translate-y-1/2 after:rounded-full after:bg-inherit";
	return (
		<>
			<div className={cn(veil, "left-0")} style={{ width: percent(start) }} />
			<div className={cn(veil, "right-0")} style={{ left: percent(end) }} />
			<div className={handle} style={{ left: percent(start) }} />
			<div className={handle} style={{ left: percent(end) }} />
		</>
	);
}
