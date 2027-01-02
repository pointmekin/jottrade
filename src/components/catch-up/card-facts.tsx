import { Link } from "@tanstack/react-router";
import { ChevronRight, Flag } from "lucide-react";
import { useCurrency } from "@/hooks/use-currency";
import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { brokenRuleSentence, CATCH_UP } from "@/lib/catch-up";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { TRADE_SIDE_LABEL } from "@/lib/trade";
import { calculateRealizedR } from "@/lib/trade-risk";
import { exitSentence, heldText, rText } from "@/lib/trade-story";
import { dayText } from "@/lib/trade-time";
import { cn } from "@/lib/utils";
import type { CatchUpTrade } from "@/server/catchUpActions";

/** What happened: the trade, its result, and one sentence about the exit. */
export function CardFacts({ trade }: { trade: CatchUpTrade }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const { timeZone } = useDayClock(trade.portfolioId);
	const result = Number(trade.netPnl ?? 0);
	const r = calculateRealizedR(trade, currency);
	const held = heldText(trade.entryDate, trade.exitDate);
	const sentence = exitSentence(trade);
	return (
		<div className="text-sm">
			<div className="flex items-center justify-between gap-3">
				<h2 className="min-w-0 text-xl font-medium">
					<Link
						to="/trades/$tradeId"
						params={{ tradeId: String(trade.id) }}
						search={{ from: CATCH_UP }}
						draggable={false}
						aria-label={`Open ${trade.symbol}`}
						className="inline-flex min-h-6 max-w-full items-center gap-0.5 rounded-sm underline-offset-4 hover:underline pointer-coarse:-my-1.5 pointer-coarse:min-h-11"
					>
						<span className="truncate">{trade.symbol}</span>
						<ChevronRight
							aria-hidden
							strokeWidth={1.5}
							className="size-4 shrink-0"
						/>
					</Link>
				</h2>
				{trade.isChanged && (
					<span className="rounded-sm bg-warning-wash px-[7px] py-0.5 text-xs text-warning">
						Changed after your review
					</span>
				)}
			</div>
			<p className="text-muted-foreground">
				{[
					TRADE_SIDE_LABEL[trade.side],
					dayText(new Date(trade.entryDate), timeZone),
					held && `held ${held.replace("Under", "under")}`,
				]
					.filter(Boolean)
					.join(", ")}
			</p>
			<p className="mt-1.5 flex items-baseline gap-2">
				<span
					className={cn(
						"text-3xl font-medium tracking-[-0.02em]",
						METRIC_TONE_CLASS[toneOf(result)],
					)}
				>
					{formatMoney(result, currency, { signed: result !== 0 })}
				</span>
				{r !== null && (
					<span className="text-muted-foreground">{rText(r)}</span>
				)}
			</p>
			{sentence && <p>{sentence}</p>}
		</div>
	);
}

/** The same small mark on a win and on a loss: a fact, not a verdict. */
export function BrokenRules({ trade }: { trade: CatchUpTrade }) {
	const { formatMoney } = useMoney();
	const currency = useCurrency();
	return (
		<>
			{trade.brokenRules.map((rule) => (
				<p key={rule.kind} className="flex gap-2 text-sm">
					<Flag
						aria-hidden
						strokeWidth={1.5}
						className="mt-px size-4 shrink-0 text-warning"
					/>
					{brokenRuleSentence(rule, trade.entryDate, currency, formatMoney)}
				</p>
			))}
		</>
	);
}
