import { Flag } from "lucide-react";
import { useMoney } from "@/hooks/use-money";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { toNumber } from "@/lib/journal-format";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { partlyClosedLabel } from "@/lib/position";
import { brokenRulesOf } from "@/lib/risk-rule-evaluation";
import { RULE_LABEL } from "@/lib/risk-rule-format";
import { mistakesText, type Trade, TradeStatus } from "@/lib/trade";
import { traderNote } from "@/lib/trade-note";
import { calculateRealizedR } from "@/lib/trade-risk";
import { knownPrices } from "@/lib/trade-story";
import { cn } from "@/lib/utils";

/** The result of a closed trade, or what an open one is worth at the last broker sync. The R bar has the colour of a trade with one, so each row has it one time. */
export function ResultCell({
	trade,
	currency,
}: {
	trade: Trade;
	currency: string;
}) {
	const { formatMoney } = useMoney();
	const value = toNumber(trade.netPnl) ?? toNumber(trade.floatingResult);
	if (value === null) return null;
	return (
		<span
			className={cn(
				calculateRealizedR(trade, currency) === null &&
					METRIC_TONE_CLASS[toneOf(value)],
			)}
		>
			{formatMoney(value, currency, { signed: true })}
		</span>
	);
}

/** One small mark for a trade that broke a rule. Its label names the rules. */
export function BrokenRuleFlag({ trade }: { trade: Trade }) {
	const check = trade.ruleCheck;
	if (!check) return null;
	const broken = brokenRulesOf(check.outcomes);
	if (!broken.length) return null;
	const label = `Broken: ${broken.map(({ kind }) => RULE_LABEL[kind].toLowerCase()).join(", ")}`;
	return (
		<span
			role="img"
			aria-label={label}
			title={label}
			className="relative z-1 ml-1.5 inline-flex align-[-2px] text-warning"
		>
			<Flag aria-hidden className="size-3.5" strokeWidth={1.5} />
		</span>
	);
}

/** The plan of a trade that is not closed, in the place of a note. */
function planText(trade: Trade) {
	if (trade.status === TradeStatus.Closed) return "";
	const { stop, target } = knownPrices(trade);
	const levels = [
		stop && `stop ${stop.text}`,
		target && `target ${target.text}`,
	]
		.filter(Boolean)
		.join(", ");
	return levels && levels[0].toUpperCase() + levels.slice(1);
}

/** One line: what is still open, the mistakes, then the words of the trader. */
export function NoteLine({ trade }: { trade: Trade }) {
	const facts = [partlyClosedLabel(trade), mistakesText(trade.mistake)].filter(
		Boolean,
	);
	const note = traderNote(trade.notes);
	const plan = planText(trade);
	if (!facts.length && !note && !plan) return null;
	return (
		<span className="block truncate text-muted-foreground">
			{facts.length > 0 && `${facts.join(". ")}. `}
			{note ? <span className="text-pen">{note}</span> : plan}
		</span>
	);
}

export function Price({
	value,
	symbol,
	className,
}: {
	value: string | null | undefined;
	symbol: string;
	className?: string;
}) {
	if (!value) return null;
	return (
		<span className={cn(className)}>
			{formatInstrumentPrice(value, symbol)}
		</span>
	);
}
