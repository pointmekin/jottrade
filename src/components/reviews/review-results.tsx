import { formatMoney } from "@/lib/currency";
import type { ReviewResultSnapshot } from "@/lib/review";

const UNAVAILABLE_TEXT = "Unavailable";

export function ReviewResults({
	results,
	currency,
	label,
}: {
	results: ReviewResultSnapshot;
	currency: string;
	label: string;
}) {
	const money = (value: string | null) =>
		value === null
			? UNAVAILABLE_TEXT
			: formatMoney(Number(value), currency, { signed: true });
	const rows: [string, string | number][] = [
		["Realized trade P&L", money(results.tradePnl)],
		["Broker adjustments", money(results.adjustmentPnl)],
		["Net deposits / withdrawals", money(results.netDeposits)],
		["Closed trades", results.closedTradeCount],
		[
			"Win rate",
			results.winRate === null
				? UNAVAILABLE_TEXT
				: `${results.winRate.toFixed(1)}%`,
		],
	];
	return (
		<section
			className="rounded-lg border bg-card space-y-4 p-4"
			aria-label={label}
		>
			<div>
				<h2 className="text-sm font-medium">{label}</h2>
				<p className="text-xs text-muted-foreground mt-3">Trading result</p>
				<p className="text-xl font-medium tracking-[-0.01em] mt-1">
					{money(results.tradingPnl)}
				</p>
			</div>
			<dl className="space-y-2 border-t border-border pt-3 text-sm">
				{rows.map(([term, value]) => (
					<div key={term} className="flex items-baseline justify-between gap-3">
						<dt className="text-muted-foreground">{term}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
			{results.missingPnlCount > 0 && (
				<p className="text-xs text-muted-foreground">
					{results.missingPnlCount} closed trades have missing P&L.
				</p>
			)}
		</section>
	);
}
