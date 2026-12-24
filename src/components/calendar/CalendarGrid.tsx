import { useMemo, useState } from "react";
import type { CalendarDay } from "@/lib/calendar-days";
import { CalendarDayCell } from "./CalendarDayCell";
import { DayTradesPopover } from "./DayTradesPopover";

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const GRID_DAYS = 6 * 7;

interface CalendarGridProps {
	year: number;
	month: number; // 1-12
	data: Record<string, CalendarDay>;
}

export function CalendarGrid({ year, month, data }: CalendarGridProps) {
	const [selectedDate, setSelectedDate] = useState<string | null>(null);

	const days = useMemo(() => {
		const firstDay = new Date(Date.UTC(year, month - 1, 1));
		const start = new Date(firstDay);
		start.setUTCDate(start.getUTCDate() - start.getUTCDay());

		const cells: { date: string; currentMonth: boolean }[] = [];
		const cursor = new Date(start);
		for (let i = 0; i < GRID_DAYS; i++) {
			cells.push({
				date: cursor.toISOString().slice(0, 10),
				currentMonth: cursor.getUTCMonth() === month - 1,
			});
			cursor.setUTCDate(cursor.getUTCDate() + 1);
		}
		return cells;
	}, [year, month]);

	return (
		<div className="rounded-lg border bg-card min-w-0 overflow-hidden">
			<div className="grid min-w-0 grid-cols-7 border-b border-border bg-background">
				{DOW.map((d) => (
					<div
						key={d}
						className="min-w-0 overflow-hidden px-0.5 py-2 text-center text-xs font-medium text-muted-foreground"
					>
						{d}
					</div>
				))}
			</div>

			<div className="grid min-w-0 grid-cols-7">
				{days.map(({ date, currentMonth }) => {
					const day = data[date];
					const isSelected = selectedDate === date;

					if (day && day.trades.length > 0) {
						return (
							<DayTradesPopover
								key={date}
								date={date}
								day={day}
								open={isSelected}
								onOpenChange={(open) => setSelectedDate(open ? date : null)}
								onTradeClick={() => setSelectedDate(null)}
							>
								<CalendarDayCell
									date={date}
									day={day}
									isCurrentMonth={currentMonth}
									onClick={setSelectedDate}
								/>
							</DayTradesPopover>
						);
					}

					return (
						<CalendarDayCell
							key={date}
							date={date}
							day={undefined}
							isCurrentMonth={currentMonth}
						/>
					);
				})}
			</div>
		</div>
	);
}
