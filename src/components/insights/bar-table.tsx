import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { useScopeSearch } from "@/hooks/use-scope-search";
import { type BarScale, scaleOf } from "@/lib/bar-scale";
import type { GroupSummary } from "@/lib/group-summary";
import {
	averageRText,
	FEW_TRADES,
	fewNote,
	isFew,
	isMarkedFew,
	winRateText,
} from "@/lib/insight-text";
import type { ScopeSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";
import { TradeStatus } from "@/lib/trade";
import { cn } from "@/lib/utils";
import { ResultBar } from "./result-bar";

const HEAD = "h-[30px] text-xs font-normal text-faint";
// The table can be in a narrow column of a wide screen, so its own width decides.
const WIDE_ONLY = "@max-3xl:hidden";
const DETAIL = "text-right text-muted-foreground @max-3xl:hidden";

/** `avgR` and `othersAvg` are left out when the source of the rows does not have them. */
export type BarRow = GroupSummary & {
	key: string;
	name: string;
	avgR?: number | null;
	/** Set on a finding only. See `HabitRow`. */
	othersAvg?: number | null;
};

export interface BarTableProps {
	/** What the table is about, for a screen reader. */
	label: string;
	/** The head of the first column. */
	groupHead: string;
	countHead?: string;
	rows: BarRow[];
	/** The Trades filter with the same closed trades as the row, or null when none has them. */
	searchOf: (key: string) => Partial<ScopeSearch> | null;
	/** Something to do about a row. */
	actionOf?: (row: BarRow) => ReactNode;
}

function GroupRow({
	row,
	scale,
	search,
	hasR,
	isHollow,
	action,
}: {
	row: BarRow;
	scale: BarScale;
	search: Partial<ScopeSearch> | null;
	hasR: boolean;
	isHollow: boolean;
	action: ReactNode;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const scope = useScopeSearch();
	const average = formatMoney(row.avgPnl, currency, { signed: true });
	const bar = (
		<ResultBar value={row.totalPnl} scale={scale} isThick isHollow={isHollow} />
	);
	return (
		<tr className="relative h-[35px] rounded-md hover:bg-hover">
			<th scope="row" className="py-1.5 pr-3 text-left font-normal">
				{search ? (
					<Link
						to="/trades"
						search={{ ...scope, status: TradeStatus.Closed, ...search }}
						aria-label={`Open ${plural(row.count, "trade")}: ${row.name}`}
						className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
					>
						{row.name}
					</Link>
				) : (
					row.name
				)}
				{isFew(row.count) && <span className="sr-only">{FEW_TRADES}</span>}
				{action && (
					<span className="relative z-10 block w-fit @3xl:ml-3 @3xl:inline-block">
						{action}
					</span>
				)}
				<span className="block text-xs text-muted-foreground @3xl:hidden">
					{`${plural(row.count, "trade")}, ${winRateText(row.winRate)} won, ${average} each`}
					{typeof row.avgR === "number" && `, ${averageRText(row.avgR)}`}
					<span className="mt-1.5 block">{bar}</span>
				</span>
			</th>
			<td className={WIDE_ONLY}>{bar}</td>
			<td className="pl-3 text-right whitespace-nowrap">
				{formatMoney(row.totalPnl, currency, { signed: true })}
			</td>
			<td className={DETAIL}>{row.count}</td>
			<td className={DETAIL}>{winRateText(row.winRate)}</td>
			<td className={DETAIL}>{average}</td>
			{hasR && <td className={DETAIL}>{averageRText(row.avgR ?? null)}</td>}
		</tr>
	);
}

/** Groups of closed trades as bars from one zero line, with their numbers. Every row opens its trades. */
export function BarTable({
	label,
	groupHead,
	countHead = "Trades",
	rows,
	searchOf,
	actionOf,
}: BarTableProps) {
	const scale = scaleOf(rows.map((row) => row.totalPnl));
	const hasR = rows.some((row) => row.avgR !== undefined);
	const counts = rows.map(({ count }) => count);
	const note = fewNote(counts, "row", "a hollow bar");
	return (
		<div className="@container space-y-2">
			<table className="w-full table-fixed text-sm">
				<caption className="sr-only">
					{`${label}. ${plural(rows.length, "row")}. Each row opens its trades.`}
				</caption>
				<thead>
					<tr>
						<th scope="col" className={cn(HEAD, "text-left")}>
							{groupHead}
						</th>
						<th
							scope="col"
							className={cn(HEAD, WIDE_ONLY, "w-[28%] @5xl:w-[34%]")}
						>
							<span className="sr-only">Bar of the result</span>
						</th>
						<th
							scope="col"
							className={cn(HEAD, "w-[5.5rem] text-right @3xl:w-[6.5rem]")}
						>
							Result
						</th>
						<th scope="col" className={cn(HEAD, WIDE_ONLY, "w-20 text-right")}>
							{countHead}
						</th>
						<th scope="col" className={cn(HEAD, WIDE_ONLY, "w-16 text-right")}>
							Won
						</th>
						<th scope="col" className={cn(HEAD, WIDE_ONLY, "w-24 text-right")}>
							Average
						</th>
						{hasR && (
							<th
								scope="col"
								className={cn(HEAD, WIDE_ONLY, "w-20 text-right")}
							>
								Average R
							</th>
						)}
					</tr>
				</thead>
				<tbody>
					{rows.map((row) => (
						<GroupRow
							key={row.key}
							row={row}
							scale={scale}
							search={searchOf(row.key)}
							hasR={hasR}
							isHollow={isMarkedFew(row.count, counts)}
							action={actionOf?.(row)}
						/>
					))}
				</tbody>
			</table>
			{note && <p className="text-xs text-muted-foreground">{note}</p>}
		</div>
	);
}
