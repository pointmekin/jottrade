import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

/** The day or week, and the way to the ones around it. On a phone the date opens the list. */
export function ReviewHeading({
	title,
	shortTitle,
	unit,
	isReviewed,
	onOpenList,
	onStep,
}: {
	title: string;
	/** For a phone, where the long one needs two lines. */
	shortTitle: string;
	unit: "day" | "week";
	/** Undefined while it loads, and for a day with nothing to review. */
	isReviewed: boolean | undefined;
	onOpenList: () => void;
	onStep: (direction: 1 | -1) => void;
}) {
	return (
		<div className="mx-auto flex w-full min-w-0 max-w-[54rem] items-center justify-between gap-2">
			<h2 className="min-w-0 text-xl font-medium tracking-[-0.01em]">
				<span className="hidden md:inline">{title}</span>
				<button
					type="button"
					aria-haspopup="dialog"
					className="-ml-1 inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-md px-1 text-left max-[24rem]:whitespace-normal md:hidden"
					onClick={onOpenList}
				>
					{shortTitle}
					<ChevronDown
						aria-hidden
						strokeWidth={1.5}
						className="size-4 shrink-0 text-faint"
					/>
				</button>
			</h2>
			{isReviewed !== undefined && (
				<Badge variant={isReviewed ? "success" : "warning"} className="mr-auto">
					{isReviewed && <Check aria-hidden className="size-3" />}
					{isReviewed ? "Reviewed" : "Not reviewed yet"}
				</Badge>
			)}
			<div className="flex shrink-0 items-center gap-1">
				<Button
					variant="outline"
					size="icon"
					aria-label={`Previous ${unit}`}
					onClick={() => onStep(-1)}
				>
					<ChevronLeft strokeWidth={1.5} />
				</Button>
				<Button
					variant="outline"
					size="icon"
					aria-label={`Next ${unit}`}
					onClick={() => onStep(1)}
				>
					<ChevronRight strokeWidth={1.5} />
				</Button>
			</div>
		</div>
	);
}
