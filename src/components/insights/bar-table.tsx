import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { useScopeSearch } from "@/hooks/use-scope-search";
import type { GroupSummary } from "@/lib/group-summary";
import {
	averageRText,
	FEW_TRADES,
	isFew,
	winRateText,
} from "@/lib/insight-text";
import type { ScopeSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";
import { TradeStatus } from "@/lib/trade";
import { cn } from "@/lib/utils";

const HEAD = "h-[30px] text-xs font-normal text-faint";
const WIDE_ONLY = "max-md:hidden";

/** `avgR` and `othersAvg` are left out when the source of the rows does not have them. */
export type BarRow = GroupSummary & {
	key: string;
	name: string;
	avgR?: number | null;
	/** Set on a finding only. See `HabitRow`. */
	othersAvg?: number | null;
};

type Scale = { min: number; max: number };

/** The shared zero line of the bars. */
const scaleOf = (rows: BarRow[]): Scale => ({
	min: Math.min(0, ...rows.map((row) => row.totalPnl)),
	max: Math.max(0, ...rows.map((row) => row.totalPnl)),
});

function ResultBar({ value, scale }: { value: number; scale: Scale }) {
	const span = scale.max - scale.min || 1;
	const zero = (-scale.min / span) * 100;
	const width = (Math.abs(value) / span) * 100;
	return (
		<div aria-hidden className="relative h-3">
			<span
				className="absolute inset-y-0 w-px bg-edge"
				style={{ left: `${zero}%` }}
			/>
			<span
				className={cn(
					"absolute top-1 h-1",
					value < 0 ? "bg-destructive" : "bg-success",
				)}
				style={{
					left: `${value < 0 ? zero - width : zero}%`,
					width: `${width}%`,
				}}
			/>
		</div>
	);
}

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
	action,
}: {
	row: BarRow;
	scale: Scale;
	search: Partial<ScopeSearch> | null;
	hasR: boolean;
	action: ReactNode;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const scope = useScopeSearch();
	const average = formatMoney(row.avgPnl, currency, { signed: true });
	return (
		<tr className="relative h-[35px] rounded-md hover:bg-hover">
			<th scope="row" className="py-1.5 pr-3 text-left font-normal">
				{search ? (
					<Link
						to="/trades"
						search={{ ...scope, status: TradeStatus.Closed, ...search }}
						aria-label={`Open ${row.count} ${row.name} trades`}
						className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
					>
						{row.name}
					</Link>
				) : (
					row.name
				)}
				{isFew(row.count) && (
					<span className="ml-1.5 whitespace-nowrap text-xs text-faint">
						{FEW_TRADES}
					</span>
				)}
				<span className="block text-xs text-muted-foreground md:hidden">
					{`${winRateText(row.winRate)} won, average ${average}`}
					{typeof row.avgR === "number" && `, ${averageRText(row.avgR)}`}
				</span>
				{action && (
					<span className="relative z-10 block w-fit md:ml-3 md:inline-block">
						{action}
					</span>
				)}
			</th>
			<td className="text-right">{row.count}</td>
			<td className={cn("text-right", WIDE_ONLY)}>
				{winRateText(row.winRate)}
			</td>
			<td className={cn("text-right", WIDE_ONLY)}>{average}</td>
			{hasR && (
				<td className={cn("text-right", WIDE_ONLY)}>
					{averageRText(row.avgR ?? null)}
				</td>
			)}
			<td className={cn("pl-10", WIDE_ONLY)}>
				<ResultBar value={row.totalPnl} scale={scale} />
			</td>
			<td className="pl-3 text-right whitespace-nowrap">
				{formatMoney(row.totalPnl, currency, { signed: true })}
			</td>
		</tr>
	);
}

/** Groups of closed trades with their result, as a table with bars. Every row opens its trades. */
export function BarTable({
	label,
	groupHead,
	countHead = "Trades",
	rows,
	searchOf,
	actionOf,
}: BarTableProps) {
	const scale = scaleOf(rows);
	const hasR = rows.some((row) => row.avgR !== undefined);
	return (
		<table className="w-full table-fixed text-sm">
			<caption className="sr-only">
				{`${label}. ${plural(rows.length, "row")}. Each row opens its trades.`}
			</caption>
			<thead>
				<tr>
					<th scope="col" className={cn(HEAD, "text-left")}>
						{groupHead}
					</th>
					<th scope="col" className={cn(HEAD, "w-12 text-right md:w-20")}>
						{countHead}
					</th>
					<th scope="col" className={cn(HEAD, WIDE_ONLY, "w-16 text-right")}>
						Won
					</th>
					<th scope="col" className={cn(HEAD, WIDE_ONLY, "w-24 text-right")}>
						Average
					</th>
					{hasR && (
						<th scope="col" className={cn(HEAD, WIDE_ONLY, "w-24 text-right")}>
							Average R
						</th>
					)}
					<th scope="col" className={cn(HEAD, WIDE_ONLY, "w-[28%]")}>
						<span className="sr-only">Bar of the result</span>
					</th>
					<th scope="col" className={cn(HEAD, "w-[6.5rem] text-right")}>
						Result
					</th>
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
						action={actionOf?.(row)}
					/>
				))}
			</tbody>
		</table>
	);
}
