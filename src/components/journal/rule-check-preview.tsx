import { Link } from "@tanstack/react-router";
import { Flag } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAccounts } from "@/hooks/use-accounts";
import { useMoney } from "@/hooks/use-money";
import { useRulePreview } from "@/hooks/use-rule-preview";
import { isOverOnlyTogether, type PreviewResult } from "@/lib/combined-risk";
import { hasViolation, RuleOutcome } from "@/lib/risk-rule-evaluation";
import { formatRuleDay } from "@/lib/risk-rule-format";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { keptRulesText, ruleSentenceOf } from "@/lib/rule-check-text";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import { zoneText } from "@/lib/trading-day";

export function RuleCheckPreview({
	values,
	portfolioId,
	onNoteChange,
}: {
	values: TradeCaptureValues;
	portfolioId: number;
	onNoteChange: (ruleNote: string) => void;
}) {
	const noteId = useId();
	const { accounts } = useAccounts();
	const account = accounts.find((item) => item.id === portfolioId);
	const { entryDate, query, check, lines, isPending } = useRulePreview(
		values,
		portfolioId,
	);
	if (!entryDate) return null;
	if (isPending)
		return (
			<Skeleton className="h-5 w-full">
				<span className="sr-only">Checking rules…</span>
			</Skeleton>
		);
	if (query.isError)
		return (
			<div className="flex flex-wrap items-center gap-2 text-sm">
				<p role="alert">Could not check rules. You can still log the trade.</p>
				<Button
					type="button"
					variant="outline"
					size="sm"
					onClick={() => query.refetch()}
				>
					Retry
				</Button>
			</div>
		);
	if (!query.data || !check?.version || !check.timezone || !check.dayKey)
		return (
			<p className="text-sm text-muted-foreground">
				No rules for this account.{" "}
				<Link
					to="/settings/rules"
					className="inline-flex min-h-11 items-center text-foreground underline sm:min-h-0"
				>
					Set rules
				</Link>
			</p>
		);
	const { timezone } = check;
	return (
		<section aria-label="Rule check" className="space-y-1.5 text-sm">
			<p className="text-muted-foreground">Your rules</p>
			<OpenRuleList
				outcomes={lines}
				currency={query.data.currency}
				timeZone={timezone}
			/>
			{lines.some(isOverOnlyTogether) && (
				<p className="text-muted-foreground">
					The saved risk check reads this trade alone, so it does not count your
					open trades.
				</p>
			)}
			{/* The server keeps a reason only with a rule that this trade breaks alone. */}
			{hasViolation(check) && (
				<div className="space-y-1.5 pt-1">
					<Label htmlFor={noteId}>Why take it anyway? (optional)</Label>
					<Textarea
						id={noteId}
						rows={1}
						className="min-h-8"
						maxLength={500}
						placeholder="One line is enough."
						value={values.ruleNote ?? ""}
						onChange={(event) => onNoteChange(event.target.value)}
					/>
				</div>
			)}
			<details className="text-xs text-muted-foreground">
				<summary className="cursor-pointer rounded-sm hover:text-foreground pointer-coarse:py-2.5">
					About this check
				</summary>
				<p className="mt-1">
					{`${account?.name ?? "Account"}, ${formatRuleDay(check.dayKey)}, ${zoneText(timezone, query.data.version?.dayEndsAt)}, rules v${check.version}. The saved risk check reads this trade alone.`}
				</p>
				<p role="note" className="mt-1">
					{RULES_DISCLAIMER}
				</p>
			</details>
		</section>
	);
}

/** Only a broken rule, or one that cannot be checked, gets a line. */
function OpenRuleList({
	outcomes,
	currency,
	timeZone,
}: {
	outcomes: PreviewResult[];
	currency: string;
	timeZone: string;
}) {
	const lines = outcomes.filter(
		({ outcome }) =>
			outcome === RuleOutcome.Violated || outcome === RuleOutcome.Unknown,
	);
	const kept = keptRulesText(outcomes);
	const { formatMoney } = useMoney();
	return (
		<div aria-live="polite" className="space-y-1.5">
			{lines.length > 0 && (
				<ul className="space-y-1">
					{lines.map((result) => (
						<li key={result.kind} className="flex items-start gap-2">
							{result.outcome === RuleOutcome.Violated ? (
								<>
									<Flag
										aria-hidden
										strokeWidth={1.5}
										className="mt-px size-4 shrink-0 text-warning"
									/>
									<span className="sr-only">Broken:</span>
								</>
							) : (
								<span
									aria-hidden
									className="mx-1 mt-2 h-0.5 w-2 shrink-0 bg-faint"
								/>
							)}
							<span
								className={
									result.outcome === RuleOutcome.Unknown
										? "text-muted-foreground"
										: undefined
								}
							>
								{ruleSentenceOf(result, currency, timeZone, formatMoney)}
							</span>
						</li>
					))}
				</ul>
			)}
			{kept && <p className="text-muted-foreground">{kept}</p>}
		</div>
	);
}
