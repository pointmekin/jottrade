import { type ReactNode, useState } from "react";
import { MetricLabel } from "@/components/metric-label";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { formatMoney } from "@/lib/currency";
import { toNumber } from "@/lib/journal-format";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { formatQuantity } from "@/lib/position";
import { type Trade, TradeStatus } from "@/lib/trade";
import {
	calculatePlannedRewardRisk,
	calculateRealizedR,
} from "@/lib/trade-risk";
import {
	type InitialRiskSnapshot,
	RiskUnavailableReason,
} from "@/lib/trade-risk-schema";
import { rText } from "@/lib/trade-story";
import { cn } from "@/lib/utils";
import { RiskCorrectionHistory, SavedRiskInputs } from "./risk-plan-records";
import { RiskRewardBar } from "./risk-reward-bar";
import { TradeRiskCorrectionForm } from "./trade-risk-correction-form";

/** What the trader risked and wanted at entry, and what came of it. A later stop does not change it. */
export function TradeRiskDetails({ trade }: { trade: Trade }) {
	const { accounts } = useAccounts();
	const account = accounts.find((item) => item.id === trade.portfolioId);
	const [isCorrecting, setIsCorrecting] = useState(false);
	const snapshot = trade.initialRiskSnapshot;
	const currency = snapshot?.accountCurrency ?? account?.currency ?? "USD";
	const hasPlan = Boolean(trade.initialRiskAmount || snapshot?.stopPrice);
	const isMismatch = Boolean(
		account && snapshot && account.currency !== snapshot.accountCurrency,
	);
	return (
		<Panel
			title="Stop and target at entry"
			description="What you risked, what you could make, and your result. A stop that you move later does not change it."
			className="space-y-4"
			actions={
				!isCorrecting && (
					<Button variant="outline" onClick={() => setIsCorrecting(true)}>
						{hasPlan ? "Correct stop and target" : "Add stop and target"}
					</Button>
				)
			}
		>
			{hasPlan ? (
				<PlanFigures
					trade={trade}
					currency={currency}
					accountCurrency={account?.currency}
				/>
			) : (
				<p className="text-sm text-pretty">
					No original stop is recorded, so JotTrade cannot show your risk or
					your result in R. Add the stop that you had at entry.
				</p>
			)}
			{hasPlan && snapshot && (
				<>
					<ScaleInNote trade={trade} snapshot={snapshot} />
					<SavedRiskInputs trade={trade} snapshot={snapshot} />
				</>
			)}
			{isMismatch && (
				<p role="alert" className="text-sm text-warning">
					{RiskUnavailableReason.CurrencyMismatch}. Saved money remains in{" "}
					{currency}.
				</p>
			)}
			{isCorrecting && (
				<TradeRiskCorrectionForm
					key={trade.id}
					trade={trade}
					onClose={() => setIsCorrecting(false)}
				/>
			)}
			<RiskCorrectionHistory trade={trade} currency={currency} />
		</Panel>
	);
}

function Figure({
	label,
	detail,
	className,
	children,
}: {
	label: ReactNode;
	detail?: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<div className="min-w-0">
			<dt className="text-sm text-muted-foreground">{label}</dt>
			<dd className={cn("text-xl font-medium break-words", className)}>
				{children}
			</dd>
			{detail && <dd className="text-sm text-muted-foreground">{detail}</dd>}
		</div>
	);
}

/** Why there is no result in R. Null when the reason is the missing risk, which has its own words. */
function missingResult(trade: Trade, isMismatch: boolean) {
	if (trade.status !== TradeStatus.Closed) return "Trade is not closed";
	if (isMismatch) return RiskUnavailableReason.CurrencyMismatch;
	if (trade.netPnl == null) return "Net P&L is unavailable";
	return trade.initialRiskSnapshot?.unavailableReason ?? "Not known";
}

function PlanFigures({
	trade,
	currency,
	accountCurrency,
}: {
	trade: Trade;
	currency: string;
	accountCurrency?: string;
}) {
	const snapshot = trade.initialRiskSnapshot;
	const reward = calculatePlannedRewardRisk(snapshot);
	const result = calculateRealizedR(trade, accountCurrency);
	const amount = toNumber(trade.initialRiskAmount);
	const isMismatch = Boolean(
		accountCurrency && snapshot && accountCurrency !== snapshot.accountCurrency,
	);
	return (
		<>
			<dl className="grid grid-cols-1 gap-x-5 gap-y-4 min-[26rem]:grid-cols-3">
				<Figure
					label="You risked"
					detail={
						trade.initialRiskPercent
							? `${Number(trade.initialRiskPercent).toFixed(2)}% of your balance`
							: "Balance at entry not recorded"
					}
				>
					{amount === null
						? (snapshot?.unavailableReason ?? "Not known")
						: formatMoney(amount, currency)}
				</Figure>
				<Figure
					label="You could make"
					detail={
						reward !== null && amount !== null
							? `${formatMoney(amount * reward, currency)} at your target`
							: undefined
					}
				>
					{reward === null ? "No target" : `${reward.toFixed(1)}R`}
				</Figure>
				<Figure
					label={
						<MetricLabel label="Your result" className="text-sm">
							<p>
								1R is the money that you risked at entry. A result of -1R is one
								full loss.
							</p>
							<p>
								{
									"The result is the net P&L after fees, divided by the original risk. A stop that you move later does not change it."
								}
							</p>
						</MetricLabel>
					}
					className={METRIC_TONE_CLASS[toneOf(result)]}
				>
					{result === null ? (
						<span className="text-sm font-normal">
							{missingResult(trade, isMismatch)}
						</span>
					) : (
						rText(result)
					)}
				</Figure>
			</dl>
			<RiskRewardBar reward={reward} result={result} />
		</>
	);
}

function ScaleInNote({
	trade,
	snapshot,
}: {
	trade: Trade;
	snapshot: InitialRiskSnapshot;
}) {
	const initial = Number(snapshot.quantity);
	const current = Number(trade.quantity);
	if (!trade.executionCount || current <= initial) return null;
	const unit = snapshot.quantityUnit.toLowerCase();
	return (
		<p className="text-sm text-muted-foreground">
			Size grew to {formatQuantity(current)} {unit} after the initial plan. R
			uses the initial risk of {formatQuantity(initial)} {unit}.
		</p>
	);
}
