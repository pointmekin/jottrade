import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import type { FormatMoney } from "@/lib/currency";
import { nextDayKey } from "@/lib/date";
import { PeriodPreset } from "@/lib/period";
import type { RuleViolation } from "@/lib/risk-rule-compliance";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import {
	addPricesText,
	formatRuleDay,
	RULE_LABEL,
} from "@/lib/risk-rule-format";
import { TradeStatus } from "@/lib/trade";
import { accountClock, tradingDayBounds } from "@/lib/trading-day";

const PAGE_SIZE = 20;

const LINK_CLASS =
	"inline-flex min-h-11 items-center rounded-sm underline focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0";

function violationDetail(
	violation: RuleViolation,
	currency: string,
	formatMoney: FormatMoney,
) {
	const { actual, limit } = violation;
	switch (violation.kind) {
		case RiskRuleKind.RequiredStop:
			return "no stop";
		case RiskRuleKind.TradeRiskAmount:
		case RiskRuleKind.DailyLoss:
			return `${formatMoney(actual ?? 0, currency)} of ${formatMoney(limit ?? 0, currency)}`;
		case RiskRuleKind.TradeRiskPercent:
			return `${(actual ?? 0).toFixed(2)}% of ${limit}%`;
		case RiskRuleKind.DailyTradeCount:
		case RiskRuleKind.OpenPositions:
			return `${actual} of ${limit}`;
		case RiskRuleKind.Cooldown:
			return `entry inside the ${limit} min wait`;
		case RiskRuleKind.LosingAdd:
			return addPricesText(violation);
	}
}

export function ViolationItem({
	violation,
	currency,
}: {
	violation: RuleViolation;
	currency: string;
}) {
	const { formatMoney } = useMoney();
	return (
		<li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-md bg-side px-3 py-2 text-sm">
			<p className="flex flex-wrap items-baseline gap-x-2">
				<span className="font-medium">
					{`${RULE_LABEL[violation.kind]}: ${violationDetail(violation, currency, formatMoney)}`}
				</span>
				<span className="text-xs text-muted-foreground">
					{`${formatRuleDay(violation.dayKey)}, rules v${violation.version}`}
				</span>
				{violation.imported && <Badge variant="outline">Imported</Badge>}
			</p>
			<p className="flex flex-wrap gap-x-3">
				{violation.sourceTradeIds.map((id) => (
					<Link
						key={id}
						to="/trades/$tradeId"
						params={{ tradeId: String(id) }}
						className={LINK_CLASS}
					>
						{`Open trade #${id}`}
					</Link>
				))}
				{violation.kind === RiskRuleKind.DailyLoss && (
					<Link
						to="/trades"
						search={{
							status: TradeStatus.Closed,
							period: PeriodPreset.Custom,
							...tradingDayBounds(
								violation.dayKey,
								nextDayKey(violation.dayKey),
								accountClock(violation),
							),
						}}
						className={LINK_CLASS}
					>
						Open the day in Trades
					</Link>
				)}
			</p>
		</li>
	);
}

export function ViolationList({ violations }: { violations: RuleViolation[] }) {
	const currency = useCurrency();
	const [shown, setShown] = useState(PAGE_SIZE);
	if (violations.length === 0)
		return <p className="text-sm">No violations in this period.</p>;
	return (
		<>
			<ul aria-label="Rule violations" className="space-y-2">
				{violations.slice(0, shown).map((violation) => (
					<ViolationItem
						key={`${violation.kind}-v${violation.version}-${violation.dayKey}-${violation.tradeId}`}
						violation={violation}
						currency={currency}
					/>
				))}
			</ul>
			{shown < violations.length && (
				<Button
					variant="outline"
					size="sm"
					onClick={() => setShown(shown + PAGE_SIZE)}
				>
					Show more
				</Button>
			)}
		</>
	);
}
