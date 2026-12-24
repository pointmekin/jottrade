import { InsightSection } from "@/components/insights/insight-section";
import type { RuleDay } from "@/lib/risk-rule-compliance";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";
import { formatRuleDay, plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";

/** More cells would be too thin to see on a phone. */
const DAYS_SHOWN = 90;

const DAY_LOOK: Record<
	RuleDay["outcome"],
	{ text: string; className: string }
> = {
	[RuleOutcome.Pass]: { text: "Kept", className: "h-3 bg-pressed" },
	[RuleOutcome.Violated]: { text: "Broke a rule", className: "h-7 bg-warning" },
	[RuleOutcome.Unknown]: {
		text: "Not known",
		className: "h-3 border border-edge border-dashed",
	},
};

/** One cell for each day with a check. A day that broke a rule stands out by height and colour. */
export function RuleDays({ days }: { days: RuleDay[] }) {
	const count = (outcome: RuleOutcome) =>
		days.filter((day) => day.outcome === outcome).length;
	const unknown = count(RuleOutcome.Unknown);
	const shown = days.slice(-DAYS_SHOWN);
	const title = `${count(RuleOutcome.Pass)} of ${plural(days.length, "day")} kept every rule`;
	const notes = [
		unknown > 0 && `${plural(unknown, "day")} could not be checked in full.`,
		shown.length < days.length && `The last ${DAYS_SHOWN} days are shown.`,
	].filter(Boolean);
	return (
		<InsightSection title={title} detail={notes.join(" ")}>
			<div
				role="img"
				aria-label={`${title}. ${count(RuleOutcome.Violated)} broke a rule.`}
			>
				<div className="flex h-7 items-end gap-px md:gap-0.5">
					{shown.map(({ dayKey, outcome }) => (
						<span
							key={dayKey}
							title={`${formatRuleDay(dayKey)}: ${DAY_LOOK[outcome].text}`}
							className={cn(
								"max-w-8 min-w-0 flex-1 rounded-xs",
								DAY_LOOK[outcome].className,
							)}
						/>
					))}
				</div>
				<div className="flex justify-between pt-1 text-xs text-faint">
					<span>{formatRuleDay(shown[0].dayKey)}</span>
					{shown.length > 1 && (
						<span>{formatRuleDay(shown[shown.length - 1].dayKey)}</span>
					)}
				</div>
			</div>
		</InsightSection>
	);
}
