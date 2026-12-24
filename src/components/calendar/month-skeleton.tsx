import { Skeleton } from "@/components/ui/skeleton";
import { MonthFrame } from "./month-frame";

const WEEKDAYS = [1, 2, 3, 4, 5];
const CELLS = Array.from({ length: 25 }, (_, index) => `cell-${index}`);

export function MonthSkeleton() {
	return (
		<div className="@container" aria-busy="true">
			<span className="sr-only">Loading the month</span>
			<MonthFrame columns={WEEKDAYS}>
				{CELLS.map((cell, index) => [
					<Skeleton
						key={cell}
						className="min-h-12 rounded-md @xl:min-h-16 @3xl:min-h-28"
					/>,
					index % WEEKDAYS.length === WEEKDAYS.length - 1 && (
						<div key={`${cell}-week`} className="hidden @xl:block" />
					),
				])}
			</MonthFrame>
		</div>
	);
}
