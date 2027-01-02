import { Link } from "@tanstack/react-router";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { ComponentProps } from "react";
import { buttonVariants } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { useCatchUpNext } from "@/hooks/use-catch-up";
import { useReviewQueueCount } from "@/hooks/use-review-queue";
import { useStartCatchUp } from "@/hooks/use-start-catch-up";
import { CATCH_UP_ROUND_SIZE } from "@/lib/catch-up";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";
import { ResultStrip } from "./result-strip";

/** The trades of the next round. Flat bars keep the place until the results are there. */
function NextStrip({
	count,
	...strip
}: { count: number } & Pick<
	ComponentProps<typeof ResultStrip>,
	"size" | "className"
>) {
	const { data } = useCatchUpNext();
	const bars =
		data?.map(({ id, netPnl }) => ({ id, result: Number(netPnl ?? 0) })) ??
		Array.from({ length: count }, (_, id) => ({ id, result: 0 }));
	return <ResultStrip hasColour bars={bars} {...strip} />;
}

/** Nobody stops in the middle of one trade. */
const hintOf = (count: number, hint: string) =>
	count > 1 ? hint : "The chart, the result and your note.";

const roundTitle = (count: number) => `Review ${plural(count, "trade")}`;

/** On Reviews: the first thing on the page, with a small step and how many wait in all. */
export function CatchUpEntry({ className }: { className?: string }) {
	const { data: total } = useReviewQueueCount();
	const start = useStartCatchUp();
	if (!total) return null;
	const count = Math.min(total, CATCH_UP_ROUND_SIZE);
	return (
		<Link
			to="/reviews/catch-up"
			onClick={start}
			className={cn(
				"group flex items-center gap-x-3 rounded-lg bg-field px-3 py-2.5 sm:gap-x-5 sm:p-4",
				className,
			)}
		>
			<NextStrip count={count} className="shrink-0 sm:hidden" />
			<NextStrip
				count={count}
				size="large"
				className="hidden shrink-0 sm:flex"
			/>
			<span className="min-w-0 flex-1">
				<span className="block text-base font-medium sm:text-xl">
					{roundTitle(count)}
				</span>
				<span className="block text-sm text-muted-foreground">
					{hintOf(count, "One at a time. Stop when you want.")}
					{total > count && ` ${total} wait in all.`}
				</span>
			</span>
			<span
				className={cn(
					buttonVariants({ variant: "outline", size: "lg" }),
					"bg-pressed font-medium ring-1 ring-edge group-hover:bg-edge max-sm:hidden",
				)}
			>
				Start
				<ArrowRight aria-hidden strokeWidth={1.5} />
			</span>
			<ChevronRight
				aria-hidden
				strokeWidth={1.5}
				className="size-4 shrink-0 text-muted-foreground sm:hidden"
			/>
		</Link>
	);
}

/** On Home, beside today: the same step without the number that waits. */
export function CatchUpLine() {
	const { data: total } = useReviewQueueCount();
	const { group } = useAccounts();
	const start = useStartCatchUp();
	if (!total) return null;
	const count = Math.min(total, CATCH_UP_ROUND_SIZE);
	return (
		<Link
			to="/reviews/catch-up"
			onClick={start}
			className="flex min-h-14 items-center gap-2.5 rounded-lg bg-field px-3 py-2.5 hover:bg-pressed"
		>
			{!group && <NextStrip count={count} className="shrink-0 gap-[3px]" />}
			<span className="min-w-0 flex-1">
				<span className="block text-base font-medium">
					{group ? "Review your trades" : roundTitle(count)}
				</span>
				<span className="block text-xs text-muted-foreground">
					{group
						? "Choose one account to start."
						: hintOf(count, "One at a time. Stop when you want.")}
				</span>
			</span>
			<ChevronRight
				aria-hidden
				strokeWidth={1.5}
				className="size-4 shrink-0 text-muted-foreground"
			/>
		</Link>
	);
}
