import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrency } from "@/hooks/use-currency";
import type { ReviewListQuery } from "@/hooks/use-review-list";
import { useReviewQueue } from "@/hooks/use-review-queue";
import { formatMoney } from "@/lib/currency";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { ReviewKind } from "@/lib/review";
import { type ReviewRow, withChosen } from "@/lib/review-list";
import { reviewDaySchema, reviewRowLabel } from "@/lib/review-period";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<ReviewKind, string> = {
	[ReviewKind.Daily]: "Days",
	[ReviewKind.Weekly]: "Weeks",
};

const ROW_LIMIT = 100;
const SKELETON_ROWS = ["one", "two", "three", "four", "five", "six"];

function RowLink({
	row,
	kind,
	portfolioId,
	isChosen,
	today,
	onChoose,
}: {
	row: ReviewRow;
	kind: ReviewKind;
	portfolioId: number | undefined;
	isChosen: boolean;
	today: string;
	onChoose?: () => void;
}) {
	const currency = useCurrency();
	return (
		<Link
			to="/reviews"
			search={(previous) => ({
				...previous,
				kind,
				day: row.start,
				start: row.start,
				account: portfolioId,
			})}
			resetScroll={false}
			aria-current={isChosen ? "true" : undefined}
			onClick={onChoose}
			className={cn(
				"flex h-[30px] items-center gap-2 rounded-md px-2 text-sm hover:bg-hover pointer-coarse:h-11",
				isChosen && "bg-secondary hover:bg-secondary",
			)}
		>
			<span className="truncate">{reviewRowLabel(row, today)}</span>
			{row.isDue && (
				<span className="size-1.5 shrink-0 rounded-full bg-warning">
					<span className="sr-only">Review due</span>
				</span>
			)}
			{row.netPnl !== null && (
				<span className={cn("ml-auto", METRIC_TONE_CLASS[toneOf(row.netPnl)])}>
					{formatMoney(row.netPnl, currency, {
						signed: true,
						maximumFractionDigits: 0,
					})}
				</span>
			)}
		</Link>
	);
}

function ListRows({
	query,
	chosen,
	unit,
	...row
}: {
	query: ReviewListQuery;
	chosen: ReviewRow;
	unit: string;
	kind: ReviewKind;
	portfolioId: number | undefined;
	today: string;
	onChoose?: () => void;
}) {
	const [isAll, setIsAll] = useState(false);
	const list = useRef<HTMLUListElement>(null);
	const isLoaded = query.data !== undefined;
	const { start } = chosen;
	useEffect(() => {
		if (isLoaded && start)
			list.current
				?.querySelector("[aria-current]")
				?.scrollIntoView({ block: "nearest" });
	}, [isLoaded, start]);

	if (query.isError)
		return (
			<div role="alert" className="space-y-2 px-2 text-sm">
				<p>{`Your ${unit}s did not load.`}</p>
				<Button variant="outline" size="sm" onClick={() => query.refetch()}>
					Try again
				</Button>
			</div>
		);
	if (!query.data)
		return (
			<div aria-hidden className="space-y-3 px-2 pt-1.5">
				{SKELETON_ROWS.map((key) => (
					<Skeleton key={key} className="h-[18px] w-full" />
				))}
			</div>
		);
	const rows = withChosen(query.data, chosen);
	const shown = isAll
		? rows
		: rows.filter((item, index) => index < ROW_LIMIT || item.start === start);
	const hiddenCount = rows.length - shown.length;
	const earlier = `earlier ${unit}`;
	return (
		<>
			{query.data.length === 0 && (
				<p className="px-2 pb-1 text-xs text-muted-foreground">
					No trades and no reviews in this period.
				</p>
			)}
			<ul ref={list} className="space-y-px">
				{shown.map((item) => (
					<li key={item.start}>
						<RowLink {...row} row={item} isChosen={item.start === start} />
					</li>
				))}
			</ul>
			{hiddenCount > 0 && (
				<Button
					variant="ghost"
					className="w-full justify-start px-2 pointer-coarse:px-2"
					onClick={() => setIsAll(true)}
				>
					{`Show ${plural(hiddenCount, earlier)}`}
				</Button>
			)}
		</>
	);
}

export function ReviewQueueButton({ onOpen }: { onOpen: () => void }) {
	const total = useReviewQueue().data?.total;
	return (
		<Button
			variant="outline"
			className="w-full justify-between px-2.5 pointer-coarse:px-3"
			onClick={onOpen}
		>
			{total === undefined
				? "Trades to review"
				: `${plural(total, "trade")} to review`}
			<ChevronRight aria-hidden className="text-faint" />
		</Button>
	);
}

/** The days or weeks of the period with their result, and a dot when a review is due. */
export function ReviewList({
	kind,
	chosen,
	onKindChange,
	onDayChange,
	onOpenQueue,
	...rows
}: {
	query: ReviewListQuery;
	kind: ReviewKind;
	chosen: ReviewRow;
	portfolioId: number | undefined;
	today: string;
	onKindChange: (kind: ReviewKind) => void;
	onDayChange: (day: string) => void;
	onOpenQueue: () => void;
	/** After a row is pressed. */
	onChoose?: () => void;
}) {
	const dateId = useId();
	const unit = kind === ReviewKind.Weekly ? "week" : "day";
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-2">
			<SegmentedControl
				label="Review by"
				options={KIND_LABEL}
				value={kind}
				onChange={onKindChange}
			/>
			<label
				htmlFor={dateId}
				className="flex items-center gap-2 pl-2 text-sm text-muted-foreground"
			>
				<span className="shrink-0">Go to</span>
				<Input
					type="date"
					id={dateId}
					aria-label="Go to date"
					value={chosen.start}
					onChange={(event) => {
						if (reviewDaySchema.safeParse(event.target.value).success)
							onDayChange(event.target.value);
					}}
				/>
			</label>
			<nav aria-label={`Your ${unit}s`} className="min-h-0 overflow-y-auto">
				<ListRows {...rows} kind={kind} chosen={chosen} unit={unit} />
			</nav>
			{rows.query.data?.some((row) => row.isDue) && (
				<p
					aria-hidden="true"
					className="flex items-center gap-2 px-2 text-xs text-muted-foreground"
				>
					<span className="size-1.5 rounded-full bg-warning" />
					Needs a review
				</p>
			)}
			<div className="space-y-1">
				<ReviewQueueButton onOpen={onOpenQueue} />
				<p className="px-2 text-xs text-muted-foreground">
					From all dates, the oldest first
				</p>
			</div>
		</div>
	);
}
