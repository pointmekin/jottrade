import { Check, Circle } from "lucide-react";
import { cn } from "@/lib/utils";

const ICON =
	"col-start-1 row-start-1 transition-[opacity,scale,filter] duration-250 ease-smooth";
const AWAY = "scale-25 opacity-0 blur-[2px]";

/** A green tick for a reviewed trade, and a quiet ring for one that waits. The two swap in place. */
export function ReviewMark({ isReviewed }: { isReviewed: boolean }) {
	return (
		<span aria-hidden className="inline-grid size-4 place-items-center">
			<Check
				strokeWidth={2}
				className={cn(ICON, "size-4 text-success", !isReviewed && AWAY)}
			/>
			<Circle
				strokeWidth={1.5}
				className={cn(ICON, "size-2.5 text-faint", isReviewed && AWAY)}
			/>
		</span>
	);
}
