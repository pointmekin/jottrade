import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useMoney } from "@/hooks/use-money";
import { useOpenRisk } from "@/hooks/use-open-risk";
import { useOverall } from "@/hooks/use-overall";
import { plannedRiskOf } from "@/lib/log-trade";
import { sumRisk } from "@/lib/open-risk";
import {
	overallAfterTrade,
	overallRoom,
	TRAILING_NOTE,
} from "@/lib/prop-limits";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { ruleEntryOf } from "@/lib/rule-entry";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import { cn } from "@/lib/utils";

/** What is left before the overall loss limit of a prop account after this trade. */
export function OverallAfterTrade({
	values,
	currency,
	portfolioId,
}: {
	values: TradeCaptureValues;
	currency: string;
	portfolioId: number | undefined;
}) {
	const { facts, isError, retry } = useOverall(portfolioId);
	const openRisk = useOpenRisk(portfolioId);
	const { formatMoney } = useMoney();
	if (isError)
		return (
			<p role="alert" className="text-sm">
				Could not read your overall room.{" "}
				<Button type="button" variant="link" onClick={() => retry()}>
					Retry
				</Button>
			</p>
		);
	if (!facts || openRisk.isPending) return null;
	const { exit } = ruleEntryOf(values, currency);
	const { text, isWarning, reason } = overallAfterTrade(
		facts,
		{ risk: plannedRiskOf(values, currency), exit },
		{
			count: openRisk.data?.length ?? 1,
			risk: openRisk.data ? sumRisk(openRisk.data) : null,
		},
		currency,
		formatMoney,
	);
	const isMissing = overallRoom(facts).kind === "missing";
	return (
		<section
			aria-label="Overall loss limit"
			className="space-y-1 text-sm text-muted-foreground"
		>
			<p aria-live="polite" className={cn(isWarning && "text-warning")}>
				{text}
			</p>
			{reason && <p>{reason}</p>}
			{isMissing && (
				<Link
					to="/settings/accounts"
					className="text-foreground underline underline-offset-4"
				>
					Edit account
				</Link>
			)}
			<p role="note" className="text-xs">
				{facts.trail
					? TRAILING_NOTE
					: "It counts closed trades only, not open results."}{" "}
				{RULES_DISCLAIMER}
			</p>
		</section>
	);
}
