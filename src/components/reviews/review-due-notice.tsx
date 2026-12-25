import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReviewKind } from "@/lib/review";
import type { ReviewRow } from "@/lib/review-list";
import { reviewRowLabel } from "@/lib/review-period";

/** The way from an empty day to the newest one that needs a review. */
export function ReviewDueNotice({
	rows,
	kind,
	today,
}: {
	rows: ReviewRow[];
	kind: ReviewKind;
	today: string;
}) {
	const due = rows.filter((row) => row.isDue);
	const newest = due.at(0);
	if (!newest) return null;
	const unit = kind === ReviewKind.Weekly ? "week" : "day";
	return (
		<div className="mx-auto mt-2 mb-2 flex w-full max-w-[54rem] flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/50 bg-warning-wash px-4 py-3 text-sm">
			<p>
				{due.length === 1
					? `1 ${unit} in this period needs a review.`
					: `${due.length} ${unit}s in this period need a review.`}
			</p>
			<Button asChild variant="outline">
				<Link
					to="/reviews"
					search={(previous) => ({
						...previous,
						kind,
						day: newest.start,
						start: newest.start,
					})}
					resetScroll={false}
				>
					{`Review ${reviewRowLabel(newest, today)}`}
					<ArrowRight aria-hidden />
				</Link>
			</Button>
		</div>
	);
}
