import { SplitBar } from "@/components/home/split-bar";
import { useMoney } from "@/hooks/use-money";
import { recordText } from "@/lib/insight-text";
import {
	LEAD_FIGURE,
	METRIC_TONE_CLASS,
	toneOf,
	UNAVAILABLE,
} from "@/lib/metric";
import type { ReviewResultSnapshot, ReviewTradeSnapshot } from "@/lib/review";
import { countInReview } from "@/lib/review-trades";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";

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
	isLead = false,
}: {
	results: ReviewResultSnapshot;
	trades: ReviewTradeSnapshot[];
	currency: string;
	label: string;
	unit: "day" | "week";
	/** The one large figure of the page. */
	isLead?: boolean;
}) {
	const { formatMoney } = useMoney();
	const money = (value: string | null) =>
		value === null
			? "Not known"
			: formatMoney(Number(value), currency, { signed: true });
	const total = results.tradingPnl === null ? null : Number(results.tradingPnl);
	const { won, lost, breakeven } = countInReview(trades);
	const period = unit === "day" ? "on this day" : "in this week";
	const rows = moneyRows(results);
	const hasResult = results.closedTradeCount > 0 || Number(total) !== 0;
	return (
		<section aria-label={label} className="space-y-4">
			{!hasResult && (
				<p className="text-sm">
					{trades.length === 0
						? `No trades ${period}. You can still write a review.`
						: `No trade closed ${period}.`}
				</p>
			)}
			{hasResult && (
				<dl className="flex flex-wrap items-end gap-x-10 gap-y-3">
					<div className="min-w-0">
						<dt className="sr-only">Result</dt>
						<dd
							className={cn(
								"font-medium break-words",
								isLead ? LEAD_FIGURE : "text-xl",
								METRIC_TONE_CLASS[toneOf(total)],
							)}
						>
							{money(results.tradingPnl)}
						</dd>
					</div>
					<div className="min-w-0 max-sm:w-full sm:max-w-96 sm:flex-1">
						<dt className="text-xs text-muted-foreground">Win rate</dt>
						<dd>
							<SplitBar won={won} even={breakeven} lost={lost} />
							<span className="text-base">
								{results.winRate === null
									? UNAVAILABLE
									: `${Number(results.winRate.toFixed(1))}%`}
							</span>{" "}
							<span className="text-muted-foreground">
								{recordText(won, lost, breakeven)}
							</span>
						</dd>
					</div>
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
