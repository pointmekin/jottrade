import { Check, CircleHelp, Flag } from "lucide-react";
import { useMoney } from "@/hooks/use-money";
import { RuleOutcome, type RuleResult } from "@/lib/risk-rule-evaluation";
import { RULE_KEPT_TEXT, ruleLineOf, setOutcomes } from "@/lib/rule-check-text";
import { cn } from "@/lib/utils";

const ICON = {
	[RuleOutcome.Pass]: Check,
	[RuleOutcome.Violated]: Flag,
	[RuleOutcome.Unknown]: CircleHelp,
	[RuleOutcome.NotSet]: CircleHelp,
};

const TONE: Partial<Record<RuleOutcome, string>> = {
	[RuleOutcome.Pass]: "text-success",
	[RuleOutcome.Violated]: "text-warning",
};

export function RuleOutcomeList({
	outcomes,
	currency,
	timeZone,
}: {
	outcomes: RuleResult[];
	currency: string;
	timeZone: string;
}) {
	const { formatMoney } = useMoney();
	return (
		<ul aria-live="polite" className="space-y-1 text-sm">
			{setOutcomes(outcomes).map((result) => {
				const Icon = ICON[result.outcome];
				return (
					<li key={result.kind} className="flex items-start gap-2">
						<Icon
							aria-hidden
							strokeWidth={1.5}
							className={cn(
								"mt-px size-4 shrink-0 text-faint",
								TONE[result.outcome],
							)}
						/>
						<span className="min-w-0 flex-1">
							{ruleLineOf(result, currency, timeZone, formatMoney)}
						</span>{" "}
						<span
							className={cn(
								"shrink-0 text-muted-foreground",
								TONE[result.outcome],
							)}
						>
							{RULE_KEPT_TEXT[result.outcome]}
						</span>
					</li>
				);
			})}
		</ul>
	);
}
