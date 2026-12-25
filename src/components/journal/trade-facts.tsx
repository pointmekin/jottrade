import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { MetricLabel } from "@/components/metric-label";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import { usePositionExecutions } from "@/hooks/use-position-executions";
import { formatMoney } from "@/lib/currency";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { resolveInstrumentSpec } from "@/lib/instruments";
import { toNumber } from "@/lib/journal-format";
import { strategyLabel } from "@/lib/playbook";
import { formatQuantity, positionSummary } from "@/lib/position";
import { QueryKey } from "@/lib/query-keys";
import type { AccountReturn } from "@/lib/risk-metrics";
import { TRADE_CONFIDENCE_LABEL, type Trade, TradeStatus } from "@/lib/trade";
import { heldText, knownPrices } from "@/lib/trade-story";
import { getStrategies } from "@/server/strategyActions";
import { DeleteTradeDialog } from "./DeleteTradeDialog";
import { TradeOverviewForm } from "./trade-overview-form";

function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
	return (
		<div className="flex min-h-7 items-center justify-between gap-3">
			<dt className="shrink-0 text-muted-foreground">{label}</dt>
			<dd className="min-w-0 break-words text-right">{children}</dd>
		</div>
	);
}

function useStrategyName(setupId: number | null | undefined) {
	const { data, isError } = useQuery({
		queryKey: [QueryKey.Strategies],
		queryFn: () => getStrategies(),
	});
	if (!setupId) return "No strategy";
	const strategy = data?.find((item) => item.id === setupId);
	if (strategy) return strategyLabel(strategy);
	return isError ? "Not loaded" : "…";
}

function RiskFact({ trade, currency }: { trade: Trade; currency: string }) {
	const amount = toNumber(trade.initialRiskAmount);
	const percent = toNumber(trade.initialRiskPercent);
	if (amount !== null) {
		const money = formatMoney(
			amount,
			trade.initialRiskSnapshot?.accountCurrency ?? currency,
		);
		return percent === null ? money : `${money}, ${percent.toFixed(2)}%`;
	}
	if (knownPrices(trade).stop) return "Not known";
	return <span className="text-warning">No stop recorded</span>;
}

/** Entered and closed quantity of an open position, and what the closed part made. */
function useOpenPart(trade: Trade) {
	const isPartial =
		trade.status === TradeStatus.Open && Boolean(trade.executionCount);
	const { data } = usePositionExecutions(trade.id, isPartial);
	if (!isPartial || !data?.replay.ok) return null;
	const summary = positionSummary(data.replay.steps);
	return summary.closed > 0 ? summary : null;
}

function Returns({
	trade,
	accountReturn,
	currency,
}: {
	trade: Trade;
	accountReturn: AccountReturn;
	currency: string;
}) {
	const priceReturn = toNumber(trade.returnPercent);
	return (
		<>
			<Fact
				label={
					<MetricLabel label="Price return" className="text-sm">
						<p>
							The move from entry to exit as a percent of the entry price. Fees,
							leverage, swaps and currency conversion are not in it.
						</p>
					</MetricLabel>
				}
			>
				{priceReturn === null
					? "Needs an entry and an exit"
					: `${priceReturn.toFixed(2)}%`}
			</Fact>
			<Fact
				label={
					<MetricLabel label="Account return" className="text-sm">
						<p>
							The result over the account balance just before entry
							{accountReturn.percent !== null &&
								`, ${formatMoney(accountReturn.balanceAtEntry, currency)}`}
							. That balance is every deposit, withdrawal, adjustment and closed
							trade before the entry time.
						</p>
					</MetricLabel>
				}
			>
				{accountReturn.percent === null
					? "No balance at entry"
					: `${accountReturn.percent.toFixed(2)}%`}
			</Fact>
		</>
	);
}

function RiskLabel({ trade, currency }: { trade: Trade; currency: string }) {
	const snapshot = trade.initialRiskSnapshot;
	if (!trade.initialRiskPercent || !snapshot?.balanceAccount) return "Risked";
	return (
		<MetricLabel label="Risked" className="text-sm">
			<p>
				What the first stop would cost, before fees. The percent is of the
				balance at entry,{" "}
				{formatMoney(
					Number(snapshot.balanceAccount),
					snapshot.accountCurrency ?? currency,
				)}
				.
			</p>
		</MetricLabel>
	);
}

/** Every fact of the trade page. Without the account return, only the six that fit beside the list. */
export function TradeFactList({
	trade,
	accountReturn,
}: {
	trade: Trade;
	accountReturn?: AccountReturn;
}) {
	const currency = useCurrency();
	const strategy = useStrategyName(trade.setupId);
	const openPart = useOpenPart(trade);
	const unit = resolveInstrumentSpec(trade.symbol).quantityUnit.toLowerCase();
	const quantity = toNumber(trade.quantity);
	const fees = toNumber(trade.fees);
	const isClosed = trade.status === TradeStatus.Closed;
	const held = isClosed ? heldText(trade.entryDate, trade.exitDate) : null;
	const size =
		quantity === null ? "Not recorded" : `${formatQuantity(quantity)} ${unit}`;
	return (
		<dl aria-label="Trade facts">
			<Fact label="Strategy">{strategy}</Fact>
			{accountReturn && trade.confidence && (
				<Fact label="Confidence">
					{TRADE_CONFIDENCE_LABEL[trade.confidence]}
				</Fact>
			)}
			<Fact label="Size">
				{openPart
					? `${formatQuantity(openPart.open)} of ${formatQuantity(openPart.entered)} ${unit} open`
					: size}
			</Fact>
			<Fact label="Entry">
				{formatInstrumentPrice(trade.entryPrice, trade.symbol)}
			</Fact>
			{isClosed && (
				<Fact label="Exit">
					{formatInstrumentPrice(trade.exitPrice, trade.symbol)}
				</Fact>
			)}
			{held && <Fact label="Held">{held}</Fact>}
			<Fact label={<RiskLabel trade={trade} currency={currency} />}>
				<RiskFact trade={trade} currency={currency} />
			</Fact>
			{openPart && (
				<Fact label="Result so far">
					{formatMoney(openPart.realizedPnl, currency, { signed: true })}
				</Fact>
			)}
			{accountReturn && Boolean(fees) && (
				<Fact label="Fees">{formatMoney(fees ?? 0, currency)}</Fact>
			)}
			{accountReturn && isClosed && (
				<Returns
					trade={trade}
					accountReturn={accountReturn}
					currency={currency}
				/>
			)}
		</dl>
	);
}

/** The facts as a short list. "Edit facts" replaces it with the form, in the same place. */
export function TradeFacts({
	trade,
	accountReturn,
	onDeleted,
}: {
	trade: Trade;
	accountReturn: AccountReturn;
	onDeleted: () => void;
}) {
	const [isEditing, setIsEditing] = useState(false);
	if (isEditing)
		return (
			<TradeOverviewForm trade={trade} onClose={() => setIsEditing(false)} />
		);
	return (
		<div>
			<TradeFactList trade={trade} accountReturn={accountReturn} />
			<div className="mt-3 -ml-2.5 flex flex-wrap gap-1">
				<Button variant="ghost" onClick={() => setIsEditing(true)}>
					Edit facts
				</Button>
				<DeleteTradeDialog trade={trade} onDeleted={onDeleted} />
			</div>
		</div>
	);
}
