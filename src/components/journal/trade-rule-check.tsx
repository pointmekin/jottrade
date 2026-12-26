import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { TraderNote } from "@/components/trader-note";
import { useCurrency } from "@/hooks/use-currency";
import { QueryKey } from "@/lib/query-keys";
import {
	RiskRuleKind,
	type RuleCheck,
	RuleOutcome,
	type StoredRuleCheck,
} from "@/lib/risk-rule-evaluation";
import { formatRuleDay, RULE_LABEL } from "@/lib/risk-rule-format";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { lowerFirst, RULE_KEPT_TEXT, setOutcomes } from "@/lib/rule-check-text";
import type { Trade } from "@/lib/trade";
import { zoneText } from "@/lib/trading-day";
import { getTradeRuleCheckNow } from "@/server/riskRuleActions";
import { DisclosureLine } from "./disclosure-line";
import { RuleOutcomeList } from "./rule-check-outcomes";

function outcomeOf(check: Pick<RuleCheck, "outcomes">) {
	const outcomes = setOutcomes(check.outcomes).map((item) => item.outcome);
	if (outcomes.includes(RuleOutcome.Violated)) return RuleOutcome.Violated;
	if (outcomes.includes(RuleOutcome.Unknown)) return RuleOutcome.Unknown;
	return outcomes.length ? RuleOutcome.Pass : RuleOutcome.NotSet;
}

function nowText(stored: StoredRuleCheck, now: RuleCheck | null | undefined) {
	if (!now?.version) return null;
	const outcome = outcomeOf(now);
	const storedOutcome = stored.reason ? RuleOutcome.Unknown : outcomeOf(stored);
	if (outcome === storedOutcome && now.version === stored.version) return null;
	return `Checked again today: ${lowerFirst(RULE_KEPT_TEXT[outcome])}, rules v${now.version}.`;
}

function StoredOutcomes({
	check,
	currency,
}: {
	check: StoredRuleCheck;
	currency: string;
}) {
	if (check.reason || !check.version || !check.timezone || !check.dayKey)
		return (
			<p className="text-sm">{`Not known: ${lowerFirst(check.reason ?? "")}`}</p>
		);
	return (
		<>
			<RuleOutcomeList
				outcomes={check.outcomes}
				currency={currency}
				timeZone={check.timezone}
			/>
			<p className="text-xs text-muted-foreground">
				{`Rules v${check.version}, ${formatRuleDay(check.dayKey)}, ${zoneText(check.timezone, check.dayEndsAt)}`}
			</p>
		</>
	);
}

/** The saved check, in one line. It speaks about the moment of entry, because later edits do not change it. */
function rulesLine(check: StoredRuleCheck) {
	if (check.reason) return { value: "Not known" };
	const outcomes = setOutcomes(check.outcomes);
	const broken = outcomes.filter(
		(item) => item.outcome === RuleOutcome.Violated,
	);
	if (broken.length === 1)
		return { value: `${RULE_LABEL[broken[0].kind]} broken`, isWarning: true };
	if (broken.length)
		return { value: `${broken.length} broken`, isWarning: true };
	if (outcomes.some((item) => item.outcome === RuleOutcome.Unknown))
		return { value: "Some not known" };
	return { value: outcomes.length ? "Kept at entry" : "No rules set" };
}

const readsOneTrade = (check: StoredRuleCheck) =>
	setOutcomes(check.outcomes).some(
		({ kind }) =>
			kind === RiskRuleKind.TradeRiskAmount ||
			kind === RiskRuleKind.TradeRiskPercent,
	);

export function TradeRules({ trade }: { trade: Trade }) {
	const accountCurrency = useCurrency();
	if (!trade.ruleCheck)
		return <TradeRuleCheck check={null} currency={accountCurrency} />;
	return (
		<DisclosureLine label="Rules" defaultOpen {...rulesLine(trade.ruleCheck)}>
			<RulesNow
				trade={trade}
				currency={trade.initialRiskSnapshot?.accountCurrency ?? accountCurrency}
			/>
		</DisclosureLine>
	);
}

function RulesNow({ trade, currency }: { trade: Trade; currency: string }) {
	const ids = { portfolioId: trade.portfolioId ?? 0, tradeId: trade.id };
	const now = useQuery({
		queryKey: [QueryKey.RuleCompliance, ids],
		queryFn: () => getTradeRuleCheckNow({ data: ids }),
		enabled: Boolean(trade.ruleCheck && trade.portfolioId),
	});
	return (
		<TradeRuleCheck
			check={trade.ruleCheck}
			now={now.data}
			currency={currency}
		/>
	);
}

export function TradeRuleCheck({
	check,
	now,
	currency,
}: {
	check: StoredRuleCheck | null | undefined;
	now?: RuleCheck | null;
	currency: string;
}) {
	const today = check && nowText(check, now);
	return (
		<section aria-label="Rule check at entry" className="space-y-2">
			{check ? (
				<StoredOutcomes check={check} currency={currency} />
			) : (
				<p className="text-sm text-muted-foreground">
					Rules not checked. JotTrade checks your rules when you log a trade.
					This one was imported, or logged before you set rules.{" "}
					<Link
						to="/settings/rules"
						className="underline underline-offset-4 hover:text-foreground"
					>
						See your rules
					</Link>
				</p>
			)}
			{check && readsOneTrade(check) && (
				<p className="text-xs text-muted-foreground">
					The risk of this trade alone. Trades that were open at the same time
					are not in it.
				</p>
			)}
			{today && <p className="text-sm">{today}</p>}
			{check?.note && (
				<dl className="text-sm">
					<dt className="text-muted-foreground">Why did you take it?</dt>
					<dd className="mt-1.5">
						<TraderNote>{check.note}</TraderNote>
					</dd>
				</dl>
			)}
			{check && (
				<p role="note" className="text-xs text-muted-foreground">
					{RULES_DISCLAIMER}
				</p>
			)}
		</section>
	);
}
