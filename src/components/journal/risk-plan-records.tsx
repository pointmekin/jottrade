import type { ReactNode } from "react";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { formatEntryDate } from "@/lib/journal-format";
import { formatQuantity } from "@/lib/position";
import { TRADE_SIDE_LABEL, type Trade } from "@/lib/trade";
import type { InitialRiskSnapshot, RiskPlan } from "@/lib/trade-risk-schema";

const SUMMARY_CLASS =
	"cursor-pointer text-muted-foreground hover:text-foreground";

function Input({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="flex justify-between gap-4 py-1.5">
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="min-w-0 text-right break-words">{children}</dd>
		</div>
	);
}

export function SavedRiskInputs({
	trade,
	snapshot,
}: {
	trade: Trade;
	snapshot: InitialRiskSnapshot;
}) {
	const { formatMoney } = useMoney();
	const { timeZone } = useDayClock(trade.portfolioId);
	const unit = snapshot.quantityUnit.toLowerCase();
	const price = (value: string | null) =>
		value ? formatInstrumentPrice(value, snapshot.symbol) : "Not recorded";
	const { quoteCurrency, accountCurrency, quoteToAccountRate } = snapshot;
	return (
		<details className="text-sm">
			<summary className={SUMMARY_CLASS}>Where these numbers come from</summary>
			<dl className="mt-2 divide-y divide-edge">
				<Input label="Trade">
					{`${snapshot.symbol} ${TRADE_SIDE_LABEL[snapshot.side].toLowerCase()}, ${formatEntryDate(snapshot.entryDate, timeZone)}`}
				</Input>
				<Input label="Entry">{price(snapshot.entryPrice)}</Input>
				<Input label="First stop">{price(snapshot.stopPrice)}</Input>
				<Input label="First target">{price(snapshot.targetPrice)}</Input>
				<Input label="First size">
					{`${formatQuantity(Number(snapshot.quantity))} ${unit}, ${Number(snapshot.contractSize).toLocaleString("en-US")} per ${unit.replace(/s$/, "")}`}
				</Input>
				{quoteCurrency !== accountCurrency && (
					<Input label="Exchange rate">
						{quoteToAccountRate
							? `1 ${quoteCurrency ?? "unit"} = ${Number(quoteToAccountRate)} ${accountCurrency}`
							: "Not recorded"}
					</Input>
				)}
				<Input label="Balance at entry">
					{snapshot.balanceAccount
						? formatMoney(Number(snapshot.balanceAccount), accountCurrency)
						: "Not recorded"}
				</Input>
				{Number(snapshot.quantity) !== Number(trade.quantity) && (
					<Input label="Size now">
						{`${formatQuantity(Number(trade.quantity))} ${unit}. The original risk does not change.`}
					</Input>
				)}
			</dl>
		</details>
	);
}

export function RiskCorrectionHistory({
	trade,
	currency,
}: {
	trade: Trade;
	currency: string;
}) {
	const { formatMoney } = useMoney();
	const { timeZone } = useDayClock(trade.portfolioId);
	const history = trade.riskCorrectionHistory ?? [];
	if (!history.length) return null;
	const risk = (plan: RiskPlan) =>
		plan.initialRiskAmount
			? formatMoney(
					Number(plan.initialRiskAmount),
					plan.initialRiskSnapshot?.accountCurrency ?? currency,
				)
			: "no risk recorded";
	return (
		<details className="text-sm">
			<summary className={SUMMARY_CLASS}>
				Correction history ({history.length})
			</summary>
			<ul className="mt-2 divide-y divide-edge">
				{history.map((item) => (
					<li key={item.revisionAfter} className="py-1.5">
						<p>{item.reason}</p>
						<p className="text-muted-foreground">
							{`${formatEntryDate(item.correctedAt, timeZone)}. Risk: ${risk(item.previous)} to ${risk(item.replacement)}.`}
						</p>
					</li>
				))}
			</ul>
		</details>
	);
}
