import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { HoverDetail } from "@/components/hover-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrency } from "@/hooks/use-currency";
import type { HomeSummary, useHomeScope } from "@/hooks/use-home";
import { useMoney } from "@/hooks/use-money";
import { AccountEntriesView } from "@/lib/account-entry";
import { averageRText } from "@/lib/insight-text";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { deepestDrop, LineUnit, linePoints } from "@/lib/result-line";
import { cn } from "@/lib/utils";
import type { HomeTrades } from "@/server/homeActions";
import { ChartMenu, type ChartView } from "./chart-menu";
import { HomeQuery } from "./home-query";
import { ResultChart } from "./result-chart";
import { ResultFigures } from "./result-figures";
import { LEAD_FIGURE } from "./today-row";

function BalanceNote({ summary }: { summary: HomeSummary }) {
	const { stats } = summary;
	if (stats.openingBalance !== 0 || stats.netDeposits !== 0) return null;
	return (
		<p className="text-sm text-muted-foreground">
			No deposits recorded, so it starts at zero.{" "}
			<Link
				to="/settings/accounts"
				search={{ entries: AccountEntriesView.Funding }}
				className="text-foreground underline underline-offset-4"
			>
				Add deposits
			</Link>
		</p>
	);
}

function RNote({ trades }: { trades: HomeTrades }) {
	const { withR, count } = trades;
	if (withR === count) return null;
	return (
		<p className="text-sm text-muted-foreground">
			{`${withR} of ${count} closed trades have an original stop. The others are not in R.`}
		</p>
	);
}

const TRADES_ONLY = "Trades only, without deposits and withdrawals.";
const RESULT_DETAIL = {
	[LineUnit.Money]: TRADES_ONLY,
	[LineUnit.R]: TRADES_ONLY,
	[LineUnit.Balance]: "Trades plus deposits and withdrawals.",
};

function Result({
	summary,
	trades,
	period,
	isLead,
}: {
	summary: HomeSummary;
	/** Without it, the line has no notes and no R. */
	trades: HomeTrades | undefined;
	period: string;
	isLead: boolean;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const [view, setView] = useState<ChartView>({
		unit: LineUnit.Money,
		isNotesOn: false,
		isDropOn: false,
	});
	const unit = view.unit === LineUnit.R && !trades ? LineUnit.Money : view.unit;
	const isInR = unit === LineUnit.R;
	const isBalance = unit === LineUnit.Balance;
	const points = linePoints(
		isBalance ? summary.equityCurve : summary.resultCurve,
		trades?.days ?? [],
		unit,
	);
	const format = (value: number, signed: boolean) =>
		isInR ? averageRText(value) : formatMoney(value, currency, { signed });
	const axisFormat = (value: number, signed: boolean) =>
		isInR
			? averageRText(value, 1)
			: formatMoney(value, currency, { signed, maximumFractionDigits: 0 });
	const { stats } = summary;
	const totalR = trades?.withR ? (points.at(-1)?.value ?? 0) : null;
	const figure = {
		[LineUnit.Money]: {
			text: format(stats.totalPnL, true),
			side: stats.totalPnL,
		},
		[LineUnit.R]: { text: averageRText(totalR), side: totalR },
		[LineUnit.Balance]: { text: format(stats.totalBalance, false), side: null },
	}[unit];
	const name = isBalance ? "Balance" : "Result";
	return (
		<>
			<div className="flex items-start justify-between gap-x-4">
				<div>
					<h2 className="text-sm text-muted-foreground">{`${name}, ${period}`}</h2>
					<HoverDetail detail={RESULT_DETAIL[unit]}>
						<span
							className={cn(
								"block font-medium",
								isLead ? LEAD_FIGURE : "text-xl",
								METRIC_TONE_CLASS[toneOf(figure.side)],
							)}
						>
							{figure.text}
						</span>
					</HoverDetail>
				</div>
				<ChartMenu
					view={{ ...view, unit }}
					hasJournal={trades !== undefined}
					onChange={(patch) => setView({ ...view, ...patch })}
				/>
			</div>
			{isBalance && <BalanceNote summary={summary} />}
			{isInR && trades && <RNote trades={trades} />}
			<div className="mt-3">
				<ResultChart
					label={name}
					points={points}
					format={format}
					axisFormat={axisFormat}
					hasZero={!isBalance}
					isNotesOn={view.isNotesOn}
					isDropOn={view.isDropOn}
				/>
			</div>
			<ResultFigures
				summary={summary}
				trades={trades}
				drop={deepestDrop(points)}
				isInR={isInR}
				isWholeAccount={isBalance}
			/>
		</>
	);
}

/** "How is it going?" One line for the chosen days. */
export function ResultSection({
	summary,
	trades,
	period,
	isLead,
}: Pick<ReturnType<typeof useHomeScope>, "summary" | "trades"> & {
	/** The chosen days, in the middle of a sentence. */
	period: string;
	isLead: boolean;
}) {
	return (
		<section
			aria-label="Result"
			className="min-w-0 rounded-lg bg-card p-4 empty:hidden"
		>
			<HomeQuery query={summary} name="result" loading={<ResultSkeleton />}>
				{(data) =>
					data.resultCurve.length > 0 && (
						<Result
							summary={data}
							trades={trades.data}
							period={period}
							isLead={isLead}
						/>
					)
				}
			</HomeQuery>
		</section>
	);
}

const ResultSkeleton = () => (
	<>
		<Skeleton className="h-10 w-32" />
		<Skeleton className="h-58 w-full" />
		<Skeleton className="h-9 w-80 max-w-full" />
	</>
);
