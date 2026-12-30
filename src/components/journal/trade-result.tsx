import type { ReactNode } from "react";
import { OpenPositionSummary } from "@/components/broker/open-position-summary";
import { useAccounts } from "@/hooks/use-accounts";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { toNumber } from "@/lib/journal-format";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { TRADE_STATUS_LABEL, type Trade, TradeStatus } from "@/lib/trade";
import { calculateRealizedR } from "@/lib/trade-risk";
import {
	exitSentence,
	knownPrices,
	planSentence,
	rText,
} from "@/lib/trade-story";
import { cn } from "@/lib/utils";

function Headline({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	return (
		<p className={cn("text-3xl font-medium tracking-[-0.02em]", className)}>
			{children}
		</p>
	);
}

function PlanSentence({ trade }: { trade: Trade }) {
	const text = planSentence(trade);
	if (!text) return null;
	return (
		<span className={cn(!knownPrices(trade).stop && "text-warning")}>
			{text}
		</span>
	);
}

/** The result, or the state of a trade that has none, and one sentence about it. */
export function TradeResult({
	trade,
}: {
	trade: Trade & { portfolioId: number };
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const { accounts } = useAccounts();
	const accountCurrency = accounts.find(
		(item) => item.id === trade.portfolioId,
	)?.currency;
	const netPnl = toNumber(trade.netPnl);
	if (trade.status === TradeStatus.Open && netPnl === null)
		return (
			<section aria-label="Result">
				<OpenPositionSummary trade={trade} />
				<p className="mt-1 text-sm text-muted-foreground">
					<PlanSentence trade={trade} />
				</p>
			</section>
		);
	if (netPnl === null)
		return (
			<section aria-label="Result">
				<Headline>
					{trade.status ? TRADE_STATUS_LABEL[trade.status] : "No result"}
				</Headline>
				<p className="mt-1 text-sm text-muted-foreground">
					{trade.status === TradeStatus.Pending ? (
						<>
							Waiting to fill. <PlanSentence trade={trade} />
						</>
					) : (
						"This trade has no saved result."
					)}
				</p>
			</section>
		);
	const realizedR = calculateRealizedR(trade, accountCurrency ?? undefined);
	const sentence = [
		realizedR === null ? null : `${rText(realizedR)}.`,
		exitSentence(trade),
	]
		.filter(Boolean)
		.join(" ");
	return (
		<section aria-label="Result">
			<Headline className={METRIC_TONE_CLASS[toneOf(netPnl)]}>
				{formatMoney(netPnl, currency, { signed: true })}
			</Headline>
			<p className="mt-1 text-sm text-muted-foreground">
				{sentence || "This trade has no exit price."}
			</p>
		</section>
	);
}
