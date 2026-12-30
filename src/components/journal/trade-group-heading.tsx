import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { TableCell } from "@/components/ui/table";
import { useMoney } from "@/hooks/use-money";
import type { TradeListData } from "@/hooks/use-trade-list";
import type { FormatMoney } from "@/lib/currency";
import { toNumber } from "@/lib/journal-format";
import { ReviewKind } from "@/lib/review";
import { plural } from "@/lib/risk-rule-format";
import {
	dayTitle,
	type ListDay,
	type TradeGroup,
	TradeGroupKind,
} from "@/lib/trade-list";
import type { TradeColumn } from "./journal-columns";
import { RESULT_COLUMN, SYMBOL_COLUMN, TIME_COLUMN } from "./journal-columns";

export type GroupSummary = Pick<TradeListData, "days" | "open" | "pending">;

export type ReviewLink = {
	portfolioId: number;
	/** A day before today, in the account's review time zone. */
	isPastDay: (day: string) => boolean;
};

const GROUP_TITLE = {
	[TradeGroupKind.Open]: "Open",
	[TradeGroupKind.Pending]: "Pending",
};

const splitText = (shown: number, total: number) =>
	shown < total ? `${shown} of ${plural(total, "trade")} on this page` : null;

function dayNotes(
	day: ListDay | undefined,
	shown: number,
	currency: string,
	formatMoney: FormatMoney,
) {
	if (!day) return [];
	const earlier =
		day.earlierPnl === null
			? null
			: `${formatMoney(day.earlierPnl, currency, { signed: true })} of it came on earlier days`;
	return [splitText(shown, day.count), earlier];
}

function groupNotes(
	{ key, kind, trades }: TradeGroup,
	summary: GroupSummary,
	currency: string,
	formatMoney: FormatMoney,
) {
	if (kind === TradeGroupKind.Day)
		return dayNotes(summary.days[key], trades.length, currency, formatMoney);
	const { count, earlier } = summary[kind];
	return [
		splitText(trades.length, count),
		earlier > 0 ? `${earlier} opened before these days` : null,
	];
}

/** The floating total of the open trades. Null when one of them is not on this page or has no price. */
function floatingTotal({ trades }: TradeGroup, count: number) {
	const results = trades.map((trade) => toNumber(trade.floatingResult));
	if (results.length < count || results.some((value) => value === null))
		return null;
	return results.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

function groupTotal(group: TradeGroup, summary: GroupSummary) {
	if (group.kind === TradeGroupKind.Day)
		return summary.days[group.key]?.netPnl ?? null;
	return group.kind === TradeGroupKind.Open
		? floatingTotal(group, summary.open.count)
		: null;
}

/** "Thu Dec 24", its result, and "Write review" when `review` is given. */
export function TradeGroupHeading({
	group,
	summary,
	columns,
	currency,
	review,
}: {
	group: TradeGroup;
	summary: GroupSummary;
	columns: TradeColumn[];
	currency: string;
	review?: ReviewLink;
}) {
	const { formatMoney } = useMoney();
	const total = groupTotal(group, summary);
	const notes = groupNotes(group, summary, currency, formatMoney).filter(
		Boolean,
	);
	const day = group.kind === TradeGroupKind.Day ? group.key : undefined;
	// One trade already shows the same amount in its row.
	const isRepeated =
		group.trades.length === 1 &&
		total !== null &&
		total === toNumber(group.trades[0].netPnl);
	const cells: Record<string, ReactNode> = {
		[RESULT_COLUMN]:
			total !== null &&
			!isRepeated &&
			formatMoney(total, currency, { signed: true }),
	};
	return (
		<tr>
			<td />
			<th
				scope="rowgroup"
				colSpan={2}
				className="h-[46px] max-w-0 pt-3 pr-3 text-left align-middle font-normal whitespace-nowrap"
			>
				<span className="font-medium">
					{group.kind === TradeGroupKind.Day
						? dayTitle(group.key)
						: GROUP_TITLE[group.kind]}
				</span>
				{review && day && (
					<Link
						to="/reviews"
						search={{
							kind: ReviewKind.Daily,
							day,
							account: review.portfolioId,
						}}
						className="relative z-1 ml-2 rounded-sm text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-2"
					>
						Write review
					</Link>
				)}
				{notes.length > 0 && (
					<span className="block text-xs text-muted-foreground @2xl:ml-3 @2xl:inline">
						{notes.join(", ")}
					</span>
				)}
			</th>
			{columns
				.filter(({ id }) => id !== TIME_COLUMN && id !== SYMBOL_COLUMN)
				.map((column) => (
					<TableCell
						key={column.id}
						className={`${column.className} pt-3 pr-3 pb-0 pl-0 font-medium text-foreground`}
					>
						{cells[column.id]}
					</TableCell>
				))}
			<td />
		</tr>
	);
}
