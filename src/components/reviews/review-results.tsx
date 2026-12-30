import type { ReactNode } from "react";
import { useMoney } from "@/hooks/use-money";
import { METRIC_TONE_CLASS, toneOf, UNAVAILABLE } from "@/lib/metric";
import type { ReviewResultSnapshot, ReviewTradeSnapshot } from "@/lib/review";
import { closedInReview, wonInReview } from "@/lib/review-trades";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";

function Figure({
	label,
	className,
	children,
}: {
	label: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<div className="min-w-0">
			<dt className="text-sm text-muted-foreground">{label}</dt>
			<dd className={cn("text-xl font-medium break-words", className)}>
				{children}
			</dd>
		</div>
	);
}

/** Money that did not come from a trade shows only when there is some. */
function moneyRows(results: ReviewResultSnapshot) {
	const isOther = Number(results.adjustmentPnl) !== 0;
	const rows: [string, string | null, boolean][] = [
		["From trades", results.tradePnl, isOther],
		["From broker adjustments", results.adjustmentPnl, isOther],
		[
			"Net deposits and withdrawals",
			results.netDeposits,
			Number(results.netDeposits) !== 0,
		],
	];
	return rows.filter(([, , isShown]) => isShown);
}

/** The result of the day or week, how many trades won, and the money that did not come from a trade. */
export function ReviewResults({
	results,
	trades,
	currency,
	label,
	unit,
}: {
	results: ReviewResultSnapshot;
	trades: ReviewTradeSnapshot[];
	currency: string;
	label: string;
	unit: "day" | "week";
}) {
	const { formatMoney } = useMoney();
	const money = (value: string | null) =>
		value === null
			? "Not known"
			: formatMoney(Number(value), currency, { signed: true });
	const total = results.tradingPnl === null ? null : Number(results.tradingPnl);
	const won = wonInReview(trades);
	const closed = trades.filter(closedInReview);
	const lost = closed.filter((trade) => Number(trade.netPnl) < 0).length;
	const breakeven = closed.filter(
		(trade) => trade.netPnl !== null && Number(trade.netPnl) === 0,
	).length;
	const period = unit === "day" ? "on this day" : "in this week";
	const rows = moneyRows(results);
	const hasResult = results.closedTradeCount > 0 || Number(total) !== 0;
	return (
		<section aria-label={label} className="space-y-4">
			{!hasResult && (
				<p className="text-sm">
					{trades.length === 0
						? `No trades ${period}. You can still write about it and finish the review.`
						: `No trade closed ${period}.`}
				</p>
			)}
			{hasResult && (
				<dl className="grid grid-cols-[1.3fr_1fr_1fr] gap-x-5 gap-y-4">
					<Figure label="Result" className={METRIC_TONE_CLASS[toneOf(total)]}>
						{money(results.tradingPnl)}
					</Figure>
					<Figure label="Trades">
						{`${won} won, `}
						<span className="whitespace-nowrap">{`${lost} lost`}</span>
						{breakeven > 0 && (
							<>
								{", "}
								<span className="whitespace-nowrap">{`${breakeven} breakeven`}</span>
							</>
						)}
					</Figure>
					<Figure label="Win rate">
						{results.winRate === null
							? UNAVAILABLE
							: `${Number(results.winRate.toFixed(1))}%`}
					</Figure>
				</dl>
			)}
			{rows.length > 0 && (
				<dl className="space-y-1.5 text-sm">
					{rows.map(([term, value]) => (
						<div
							key={term}
							className="flex items-baseline justify-between gap-3"
						>
							<dt className="text-muted-foreground">{term}</dt>
							<dd>{money(value)}</dd>
						</div>
					))}
				</dl>
			)}
			{results.missingPnlCount > 0 && (
				<p className="text-sm text-warning">
					{`${plural(results.missingPnlCount, "closed trade")} without a saved result. The numbers do not include ${results.missingPnlCount === 1 ? "it" : "them"}.`}
				</p>
			)}
		</section>
	);
}
