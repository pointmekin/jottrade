import { Link } from "@tanstack/react-router";
import { InsightSection } from "@/components/insights/insight-section";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { METRIC_TONE_CLASS, toneOf, UNAVAILABLE } from "@/lib/metric";
import { ComplianceUnit, type RuleTally } from "@/lib/risk-rule-compliance";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { plural, RULE_LABEL } from "@/lib/risk-rule-format";
import { ruleLimitText } from "@/lib/rule-limit";
import { cn } from "@/lib/utils";
import type { RuleInsightsResult } from "@/server/riskRuleActions";

const HEAD = "h-[30px] text-right text-xs font-normal text-faint";
const WIDE_ONLY = "max-md:hidden";

function checkedText({ pass, violated, unknown, unit }: RuleTally) {
	const item = unit === ComplianceUnit.Day ? "day" : "trade";
	const checked = `${plural(pass + violated + unknown, item)} checked`;
	return unknown ? `${checked}, ${unknown} not known` : checked;
}

/** The share of the checks that kept the rule. The rest has the colour of a break, as in the days above. */
function KeptBar({ kept, broken }: { kept: number; broken: number }) {
	return (
		<span aria-hidden className="flex h-2 gap-0.5">
			{kept > 0 && (
				<span className="rounded-xs bg-pressed" style={{ flex: kept }} />
			)}
			{broken > 0 && (
				<span
					className="min-w-1 rounded-xs bg-warning"
					style={{ flex: broken }}
				/>
			)}
		</span>
	);
}

function RuleRow({
	kind,
	data,
	onOpenBreaks,
}: {
	kind: RiskRuleKind;
	data: RuleInsightsResult;
	onOpenBreaks: (kind: RiskRuleKind) => void;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const limit =
		ruleLimitText(kind, data.currentRules, currency, formatMoney) ??
		"Not set now";
	const tally = data.tallies.find((each) => each.kind === kind);
	const known = tally ? tally.pass + tally.violated : 0;
	const violated = tally?.violated ?? 0;
	const pnl = data.violatedPnl[kind];
	return (
		<tr className="relative h-[35px] hover:bg-hover">
			<th scope="row" className="py-1.5 pr-3 text-left font-normal">
				{violated > 0 ? (
					<button
						type="button"
						aria-label={`Show ${plural(violated, "break")} of ${RULE_LABEL[kind]}`}
						onClick={() => onOpenBreaks(kind)}
						className="text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
					>
						{RULE_LABEL[kind]}
					</button>
				) : (
					RULE_LABEL[kind]
				)}
				<span className="block text-xs text-muted-foreground md:hidden">
					{limit}
				</span>
				<span className="block text-xs text-faint">
					{tally ? checkedText(tally) : "Nothing to check yet"}
				</span>
			</th>
			<td className={cn("pr-3 text-muted-foreground", WIDE_ONLY)}>{limit}</td>
			<td className={cn("px-3", WIDE_ONLY)}>
				{tally && known > 0 && (
					<KeptBar kept={tally.pass} broken={tally.violated} />
				)}
			</td>
			<td className="text-right">
				{tally && known
					? `${Math.round((tally.pass / known) * 100)}%`
					: UNAVAILABLE}
			</td>
			<td className="text-right">{violated}</td>
			<td
				className={cn(
					"text-right whitespace-nowrap",
					METRIC_TONE_CLASS[toneOf(pnl ?? null)],
				)}
			>
				{pnl === undefined
					? UNAVAILABLE
					: formatMoney(pnl, currency, { signed: true })}
			</td>
		</tr>
	);
}

/** Each rule with its limit now, how often it was kept, and the result of the trades that broke it. */
export function RulesTable({
	data,
	onOpenBreaks,
}: {
	data: RuleInsightsResult;
	onOpenBreaks: (kind: RiskRuleKind) => void;
}) {
	const { formatMoney } = useMoney();
	const kinds = Object.values(RiskRuleKind).filter(
		(kind) =>
			data.tallies.some((tally) => tally.kind === kind) ||
			ruleLimitText(kind, data.currentRules, "USD", formatMoney) !== null,
	);
	return (
		<InsightSection
			title="Your rules"
			actions={
				<Button asChild variant="outline" size="sm">
					<Link to="/settings/rules">Edit rules</Link>
				</Button>
			}
		>
			<table className="w-full table-fixed text-sm">
				<caption className="sr-only">
					Your rules. A row shows the breaks of the rule.
				</caption>
				<thead>
					<tr>
						<th scope="col" className={cn(HEAD, "text-left")}>
							Rule
						</th>
						<th scope="col" className={cn(HEAD, WIDE_ONLY, "text-left")}>
							Limit now
						</th>
						<th scope="col" className={cn(HEAD, WIDE_ONLY, "w-[26%]")}>
							<span className="sr-only">Bar of kept and broken</span>
						</th>
						<th scope="col" className={cn(HEAD, "w-12 md:w-16")}>
							Kept
						</th>
						<th scope="col" className={cn(HEAD, "w-14 md:w-20")}>
							Broken
						</th>
						<th scope="col" className={cn(HEAD, "w-24 md:w-36")}>
							Result of breaks
						</th>
					</tr>
				</thead>
				<tbody>
					{kinds.map((kind) => (
						<RuleRow
							key={kind}
							kind={kind}
							data={data}
							onOpenBreaks={onOpenBreaks}
						/>
					))}
				</tbody>
			</table>
			<p className="text-xs text-muted-foreground">
				Each trade is checked alone, without the risk of your other open trades.
				Log trade warns you about that.
			</p>
		</InsightSection>
	);
}
