import { MetricCard } from "@/components/metric-card";
import { useAccounts } from "@/hooks/use-accounts";
import { useCurrency } from "@/hooks/use-currency";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { UNAVAILABLE } from "@/lib/metric";
import {
	type Drawdown,
	type HoldTime,
	MIN_SHARPE_DAYS,
	type PayoffRatio,
	type SharpeResult,
} from "@/lib/risk-metrics";
import { plural } from "@/lib/risk-rule-format";
import { twoFallsText, withoutExitText } from "@/lib/risk-text";
import { tradingDay } from "@/lib/trading-day";

export interface RiskMetricsData {
	sharpe: SharpeResult;
	maxDrawdown: Drawdown;
	payoff: PayoffRatio;
	holdTime: HoldTime;
	closedTrades: number;
}

function formatHold(hours: number): string {
	if (hours < 1) return `${Math.round(hours * 60)}m`;
	if (hours < 24) return `${Math.round(hours)}h`;
	return `${Math.round(hours / 24)}d`;
}

function sharpeSub({ value, days }: SharpeResult): string {
	if (value !== null) return `${days} trading days · annualized`;
	if (days < MIN_SHARPE_DAYS)
		return `Needs ${MIN_SHARPE_DAYS} trading days · ${days} so far`;
	return "Daily returns do not vary";
}

function drawdownSub(drawdown: Drawdown, today: string): string {
	const { dollars, percent } = drawdown;
	if (dollars <= 0) return "No drawdown in this period";
	if (percent === null) return "Peak balance was not positive";
	const days = twoFallsText(drawdown, today);
	if (!days) return `${percent.toFixed(1)}% from peak`;
	return `${days.dollars}. Largest in percent: ${percent.toFixed(1)}% from peak, ${days.percent}`;
}

function holdSub({ withoutExit }: HoldTime, closedTrades: number): string {
	if (closedTrades === 0) return "No closed trades";
	const counted = closedTrades - withoutExit;
	return [
		counted > 0 && `Entry to exit · ${plural(counted, "trade")}`,
		withoutExitText(withoutExit),
	]
		.filter(Boolean)
		.join(". ");
}

export function RiskMetrics({
	metrics,
	isAccountWide,
}: {
	metrics: RiskMetricsData;
	isAccountWide?: boolean;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const isGroup = useAccounts().group !== undefined;
	const wide = isGroup ? "All counted accounts" : "Account-wide";
	const accountWide = (sub: string) =>
		isAccountWide ? `${wide} · ${sub}` : sub;
	const { sharpe, maxDrawdown, payoff, holdTime, closedTrades } = metrics;
	const today = tradingDay(new Date(), useDayClock());
	const money = (value: number) =>
		formatMoney(value, currency, { maximumFractionDigits: 0 });

	return (
		<div className="metric-row grid-cols-2 md:grid-cols-4">
			<MetricCard
				label="Sharpe (realized)"
				value={sharpe.value?.toFixed(2) ?? UNAVAILABLE}
				sub={
					isGroup
						? "Choose one account to see it"
						: accountWide(sharpeSub(sharpe))
				}
				definition={
					<>
						<p>
							{
								"Mean daily return over its standard deviation, times √252, or √365 when the period has a result on a weekend day. A day's return is its trading P&L over the balance at the start of that day."
							}
						</p>
						<p>
							{`Idle weekdays count as zero. Only closed trades count; open positions are not marked to market. Shown from ${MIN_SHARPE_DAYS} trading days.`}
						</p>
					</>
				}
			/>
			<MetricCard
				label="Max drawdown"
				value={money(-maxDrawdown.dollars || 0)}
				sub={accountWide(
					isGroup && maxDrawdown.dollars > 0
						? "The accounts together"
						: drawdownSub(maxDrawdown, today),
				)}
				definition={
					<>
						<p>
							{
								"Largest fall in trading P&L from an earlier high in this period, at the end of each day. A loss that is won back on the same day does not count."
							}
						</p>
						{isGroup && (
							<p>
								It is the fall of all counted accounts together, not the sum of
								their own falls. A percent of the balance needs one account.
							</p>
						)}
						<p>
							Deposits and withdrawals move the high with the balance, so they
							never count as a drawdown.
						</p>
						{!isGroup && (
							<p>
								The percent divides a fall by the balance at its high. The
								largest fall in percent can be another one than the largest in
								money. Then both show their days. A withdrawal does not change
								the percent of a fall, and a deposit raises the high. A fall
								before the first recorded deposit counts for the percent only
								when it is the largest in money.
							</p>
						)}
					</>
				}
			/>
			<MetricCard
				label="Payoff ratio"
				value={payoff.ratio?.toFixed(2) ?? UNAVAILABLE}
				sub={
					payoff.avgWin !== null && payoff.avgLoss !== null
						? `Avg win ${money(payoff.avgWin)} ÷ avg loss ${money(payoff.avgLoss)}`
						: `Needs a win and a loss · ${payoff.wins}W / ${payoff.losses}L`
				}
				definition={
					<>
						<p>
							Average winning trade over the average losing trade. Breakeven
							trades are left out.
						</p>
						<p>
							It compares average outcomes. Original planned reward/risk and
							realized net R are shown separately on trade details when an
							initial plan is available.
						</p>
					</>
				}
			/>
			<MetricCard
				label="Avg hold time"
				value={
					holdTime.hours === null ? UNAVAILABLE : formatHold(holdTime.hours)
				}
				sub={holdSub(holdTime, closedTrades)}
				definition={
					<p>
						Mean time from entry to exit of the closed trades in this period. A
						trade without an exit time is left out.
					</p>
				}
			/>
		</div>
	);
}
