import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { type ReactNode, useState } from "react";
import { MetricLabel } from "@/components/metric-label";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { usePositionExecutions } from "@/hooks/use-position-executions";
import { goToFills } from "@/lib/fills-section";
import { dataSourceOf } from "@/lib/import-record";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { toNumber } from "@/lib/journal-format";
import type { AddCheck } from "@/lib/losing-add";
import { strategyLabel } from "@/lib/playbook";
import { formatQuantity, hasOwnFills, positionSummary } from "@/lib/position";
import { QueryKey } from "@/lib/query-keys";
import type { AccountReturn } from "@/lib/risk-metrics";
import { TRADE_CONFIDENCE_LABEL, type Trade, TradeStatus } from "@/lib/trade";
import { heldText, knownPrices, moveText } from "@/lib/trade-story";
import { hasFillFacts, unitOfTrade } from "@/lib/trade-update";
import { getStrategies } from "@/server/strategyActions";
import { DeleteTradeButton } from "./delete-trade-button";
import { DuplicateTradeButton } from "./duplicate-trade-button";
import { LosingAdd } from "./losing-add";
import { TradeOverviewForm } from "./trade-overview-form";

/** Beside the list, a row. On the page of a trade, a cell with its name on top. */
function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
	return (
		<div className="flex min-h-7 items-center justify-between gap-3 group-data-cells/facts:block">
			<dt className="shrink-0 text-muted-foreground">{label}</dt>
			<dd className="min-w-0 break-words text-right group-data-cells/facts:mt-0.5 group-data-cells/facts:text-left group-data-cells/facts:text-base">
				{children}
			</dd>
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
	const { formatMoney } = useMoney();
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

const signedPercent = (value: number) =>
	`${value > 0 ? "+" : ""}${value.toFixed(2)}%`;

function Returns({
	trade,
	accountReturn,
	currency,
}: {
	trade: Trade;
	accountReturn: AccountReturn;
	currency: string;
}) {
	const { formatMoney } = useMoney();
	const priceReturn = toNumber(trade.returnPercent);
	const percent = priceReturn === null ? null : signedPercent(priceReturn);
	const move = moveText(trade);
	const priceMove = move && percent ? `${move} (${percent})` : percent;
	return (
		<>
			<Fact
				label={
					<MetricLabel label="Price move" className="text-sm">
						<p>
							How far the price went from entry to exit, and the percent of the
							entry price. A plus means it went your way, for a long and for a
							short.
						</p>
						<p>Fees, leverage, swaps and currency conversion are not in it.</p>
					</MetricLabel>
				}
			>
				{priceMove ?? "Needs an entry and an exit"}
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
					: signedPercent(accountReturn.percent)}
			</Fact>
		</>
	);
}

function RiskLabel({ trade, currency }: { trade: Trade; currency: string }) {
	const { formatMoney } = useMoney();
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

function PriceFacts({ trade }: { trade: Trade }) {
	return (
		<>
			<Fact
				label={trade.status === TradeStatus.Pending ? "Planned entry" : "Entry"}
			>
				{formatInstrumentPrice(trade.entryPrice, trade.symbol)}
			</Fact>
			{trade.status === TradeStatus.Closed && (
				<Fact label="Exit">
					{formatInstrumentPrice(trade.exitPrice, trade.symbol)}
				</Fact>
			)}
		</>
	);
}

/** The size, and for a position that is partly closed what is open and what the rest made. */
function SizeFacts({ trade, currency }: { trade: Trade; currency: string }) {
	const { formatMoney } = useMoney();
	const openPart = useOpenPart(trade);
	const unit = unitOfTrade(trade);
	const quantity = toNumber(trade.quantity);
	const size =
		quantity === null ? "Not recorded" : `${formatQuantity(quantity)} ${unit}`;
	if (!openPart) return <Fact label="Size">{size}</Fact>;
	return (
		<>
			<Fact label="Size">
				{`${formatQuantity(openPart.open)} of ${formatQuantity(openPart.entered)} ${unit} open`}
			</Fact>
			<Fact label="Result so far">
				{formatMoney(openPart.realizedPnl, currency, { signed: true })}
			</Fact>
		</>
	);
}

/** The facts that fit beside the list. */
export function TradeFactList({ trade }: { trade: Trade }) {
	const currency = useCurrency();
	const strategy = useStrategyName(trade.setupId);
	const held =
		trade.status === TradeStatus.Closed
			? heldText(trade.entryDate, trade.exitDate)
			: null;
	return (
		<dl
			aria-label="Trade facts"
			className="@lg:grid @lg:grid-cols-2 @lg:gap-x-10"
		>
			<Fact label="Strategy">{strategy}</Fact>
			<SizeFacts trade={trade} currency={currency} />
			<PriceFacts trade={trade} />
			{held && <Fact label="Held">{held}</Fact>}
			<Fact label={<RiskLabel trade={trade} currency={currency} />}>
				<RiskFact trade={trade} currency={currency} />
			</Fact>
		</dl>
	);
}

/** The cells of the trade page. */
function FactCells({ children }: { children: ReactNode }) {
	return (
		<dl
			aria-label="Trade facts"
			data-cells=""
			className="group/facts grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4"
		>
			{children}
		</dl>
	);
}

/** The facts of the trade page, where the strategy, the fills and the risk have their own section. */
function TradePageFacts({
	trade,
	accountReturn,
}: {
	trade: Trade;
	accountReturn: AccountReturn;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const fees = toNumber(trade.fees);
	const held =
		trade.status === TradeStatus.Closed
			? heldText(trade.entryDate, trade.exitDate)
			: null;
	// "Fills" has them for the other trades.
	const hasPrices = !hasOwnFills(trade) || trade.status === TradeStatus.Pending;
	return (
		<FactCells>
			{hasPrices && <PriceFacts trade={trade} />}
			{held && <Fact label="Held">{held}</Fact>}
			<SizeFacts trade={trade} currency={currency} />
			{Boolean(fees) && (
				<Fact label="Fees">{formatMoney(fees ?? 0, currency)}</Fact>
			)}
			{trade.status === TradeStatus.Closed && (
				<Returns
					trade={trade}
					accountReturn={accountReturn}
					currency={currency}
				/>
			)}
			{trade.confidence && (
				<Fact label="Confidence">
					{TRADE_CONFIDENCE_LABEL[trade.confidence]}
				</Fact>
			)}
		</FactCells>
	);
}

/** Where the facts come from, and the way to the place that can change them. */
function FillSource({ trade }: { trade: Trade }) {
	const { data } = usePositionExecutions(trade.id, !trade.groupedIntoId);
	const source = dataSourceOf(trade);
	if (!source)
		return (
			<>
				<p>These facts come from the fills.</p>
				<Button variant="outline" onClick={goToFills}>
					Edit fills
				</Button>
			</>
		);
	if (trade.groupedIntoId)
		return (
			<p>
				{/* A row with its own fills stays read-only also after an ungroup. */}
				{trade.executionCount
					? `These facts come from ${source}, so you cannot edit them.`
					: `These facts come from ${source}. Ungroup the position to edit this row.`}{" "}
				<Link
					to="/trades/$tradeId"
					params={{ tradeId: String(trade.groupedIntoId) }}
					className="text-foreground underline"
				>
					Go to the position
				</Link>
			</p>
		);
	if (!data?.legs.length)
		return <p>{`These facts come from ${source}, so you cannot edit them.`}</p>;
	return (
		<>
			<p>{`These facts come from ${source}. You can ungroup the position in its fills.`}</p>
			<Button variant="outline" onClick={goToFills}>
				Go to fills
			</Button>
		</>
	);
}

/** The facts that the form cannot change, above the ones that it can. */
function FillFacts({ trade }: { trade: Trade }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	return (
		<div className="mb-5 space-y-3">
			<FactCells>
				<PriceFacts trade={trade} />
				<SizeFacts trade={trade} currency={currency} />
				<Fact label="Fees">
					{formatMoney(toNumber(trade.fees) ?? 0, currency)}
				</Fact>
			</FactCells>
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-muted-foreground">
				<FillSource trade={trade} />
			</div>
		</div>
	);
}

/** What the chart above it does not show. "Edit facts" replaces it with the form, in the same place. */
export function TradeFacts({
	trade,
	accountReturn,
	losingAdd,
	onDeleted,
}: {
	trade: Trade;
	accountReturn: AccountReturn;
	losingAdd: AddCheck | null;
	onDeleted: () => void;
}) {
	const [isEditing, setIsEditing] = useState(false);
	if (isEditing)
		return (
			<Panel title="Edit facts">
				{hasFillFacts(trade) && <FillFacts trade={trade} />}
				<TradeOverviewForm trade={trade} onClose={() => setIsEditing(false)} />
			</Panel>
		);
	return (
		<Panel
			title="The trade"
			actions={
				<>
					<Button variant="outline" onClick={() => setIsEditing(true)}>
						<Pencil aria-hidden />
						Edit facts
					</Button>
					<DuplicateTradeButton trade={trade} />
					<DeleteTradeButton trade={trade} onDeleted={onDeleted} />
				</>
			}
		>
			<div className="space-y-5">
				<TradePageFacts trade={trade} accountReturn={accountReturn} />
				<LosingAdd trade={trade} check={losingAdd} />
			</div>
		</Panel>
	);
}
