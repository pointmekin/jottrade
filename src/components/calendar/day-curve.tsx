import { ResultSides } from "@/components/result-sides";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { type CalendarDay, dayCurve } from "@/lib/calendar-days";
import { hourLabel, wallClock } from "@/lib/date";
import { type DayClock, dayStartHour } from "@/lib/trading-day";
import { formatResult } from "./calendar-money";

const HEIGHT = 100;
const EDGE = 8;
const HOUR = 60;
const DAY_MINUTES = 24 * HOUR;
const AXIS_HOURS = [0, 12, 24];

/** The minutes since the day began, on the clock of its zone. */
function minuteInDay(at: Date, { timeZone, dayEndsAt }: DayClock) {
	const [hour, minute] = wallClock(at, timeZone).time.split(":").map(Number);
	return (
		(hour * HOUR + minute - dayStartHour(dayEndsAt) * HOUR + DAY_MINUTES) %
		DAY_MINUTES
	);
}

const timeText = (minute: number) =>
	`${hourLabel(Math.floor(minute / HOUR)).slice(0, 2)}:${String(minute % HOUR).padStart(2, "0")}`;

/** The result through one day, from its first exit. It moves in steps, when a trade closes. Today it stops at now. */
export function DayCurve({
	day,
	clock,
	isToday,
}: {
	day: CalendarDay;
	clock: DayClock;
	isToday: boolean;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const { dayEndsAt } = clock;
	const minuteOf = (at: Date) => minuteInDay(at, clock);
	const points = dayCurve(day, minuteOf);
	const last = points[points.length - 1];
	if (!last) return null;
	const totals = [0, ...points.map((point) => point.total)];
	const top = Math.max(...totals);
	const span = top - Math.min(...totals) || 1;
	const y = (total: number) =>
		EDGE + ((top - total) / span) * (HEIGHT - 2 * EDGE);
	const zero = y(0);
	const end = isToday
		? Math.max(minuteOf(new Date()), last.minute)
		: DAY_MINUTES;
	const steps = points.map(
		({ minute, total }) => `H${minute}V${y(total).toFixed(1)}`,
	);
	const text = points
		.map(
			({ minute, total }) =>
				`${timeText((minute + dayEndsAt * HOUR) % DAY_MINUTES)} ${formatResult(total, currency, formatMoney)}`,
		)
		.join(", ");
	return (
		<div className="mt-4">
			<div className="relative h-[84px]">
				<svg
					viewBox={`0 0 ${DAY_MINUTES} ${HEIGHT}`}
					preserveAspectRatio="none"
					role="img"
					aria-label={`Result through the day: ${text}`}
					className="absolute inset-0 size-full overflow-visible"
				>
					<ResultSides
						line={`M${points[0].minute} ${zero}${steps.join("")}H${end}`}
						zero={zero}
						width={DAY_MINUTES}
						start={points[0].minute}
					/>
					<line
						x1="0"
						x2={DAY_MINUTES}
						y1={zero}
						y2={zero}
						className="stroke-pressed"
						vectorEffect="non-scaling-stroke"
					/>
				</svg>
				{isToday && (
					<span
						aria-hidden
						className="absolute size-[7px] -translate-1/2 rounded-full bg-foreground"
						style={{
							left: `${(end / DAY_MINUTES) * 100}%`,
							top: `${y(last.total)}%`,
						}}
					/>
				)}
			</div>
			<div
				aria-hidden
				className="flex justify-between text-[11px] leading-4 text-faint tabular-nums"
			>
				{AXIS_HOURS.map((hour) => (
					<span key={hour}>
						{hourLabel(dayEndsAt ? (dayEndsAt + hour) % 24 : hour)}
					</span>
				))}
			</div>
		</div>
	);
}
