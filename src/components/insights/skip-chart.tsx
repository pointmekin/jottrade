// Only loaded through React.lazy, so recharts stays out of the first bundle.
// react-doctor-disable-next-line react-doctor/prefer-dynamic-import
import {
	Line,
	LineChart,
	ReferenceLine,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import {
	AXIS_TICK,
	TOOLTIP_CONTENT_STYLE,
	TOOLTIP_LABEL_STYLE,
} from "@/components/dashboard/chart-theme";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import type { SkipPoint } from "@/lib/insights";

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	month: "short",
	day: "numeric",
});

/** A day key is a civil date, so it formats in UTC to keep the same date. */
const dayText = (day: string) =>
	DAY_FORMAT.format(new Date(`${day}T00:00:00Z`));

const LINE = { type: "stepAfter", dot: false, strokeWidth: 1.5 } as const;

export function SkipChart({ points }: { points: SkipPoint[] }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	return (
		<ResponsiveContainer width="100%" height="100%">
			<LineChart
				data={points}
				margin={{ top: 5, right: 8, left: 0, bottom: 0 }}
			>
				<XAxis
					dataKey="day"
					stroke="var(--border)"
					tick={AXIS_TICK}
					tickLine={false}
					minTickGap={48}
					tickFormatter={dayText}
				/>
				<YAxis
					stroke="var(--border)"
					axisLine={false}
					tick={AXIS_TICK}
					tickLine={false}
					width={62}
					tickFormatter={(value: number) =>
						formatMoney(value, currency, { maximumFractionDigits: 0 })
					}
				/>
				<Tooltip
					contentStyle={TOOLTIP_CONTENT_STYLE}
					labelStyle={TOOLTIP_LABEL_STYLE}
					itemStyle={{ color: "var(--popover-foreground)" }}
					labelFormatter={(day) => dayText(String(day))}
					formatter={(value, name) => [
						formatMoney(Number(value), currency, { signed: true }),
						name,
					]}
				/>
				<ReferenceLine y={0} stroke="var(--edge)" />
				<Line
					{...LINE}
					name="Without them"
					dataKey="without"
					stroke="var(--muted-foreground)"
					strokeDasharray="2 3"
				/>
				<Line
					{...LINE}
					name="Actual"
					dataKey="actual"
					stroke="var(--foreground)"
				/>
			</LineChart>
		</ResponsiveContainer>
	);
}
