import type { CSSProperties, ReactNode } from "react";
import { WEEKDAY_NAMES } from "@/lib/date";

/** On a phone the week total takes a row of its own, so that seven days fit at 320px. */
const WEEK_COLUMN = "4.5rem";

function WeekdayNames({ columns }: { columns: number[] }) {
	return (
		<>
			{columns.map((weekday) => (
				<div
					key={weekday}
					className="overflow-hidden px-[3px] @min-[22rem]:px-1.5 py-1.5 text-xs text-faint @xl:px-2"
				>
					{WEEKDAY_NAMES[weekday].slice(0, 3)}
					<span className="hidden @3xl:inline">
						{WEEKDAY_NAMES[weekday].slice(3)}
					</span>
				</div>
			))}
			<div className="hidden py-1.5 text-right text-xs text-faint @xl:block">
				Week
			</div>
		</>
	);
}

/** The columns of the month, for its days and for its loading state. */
export function MonthFrame({
	columns,
	children,
}: {
	columns: number[];
	children: ReactNode;
}) {
	const days = `repeat(${columns.length}, minmax(0, 1fr))`;
	return (
		<div
			className="-mx-2 grid grid-cols-(--days) gap-1 @xl:mx-0 @xl:grid-cols-(--days-and-week)"
			style={
				{
					"--days": days,
					"--days-and-week": `${days} ${WEEK_COLUMN}`,
				} as CSSProperties
			}
		>
			<WeekdayNames columns={columns} />
			{children}
		</div>
	);
}
