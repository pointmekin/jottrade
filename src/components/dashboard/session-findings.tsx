import { AddToReviewButton } from "@/components/dashboard/add-to-review-button";
import { InsightSection } from "@/components/insights/insight-section";
import { ScopeTradesLink } from "@/components/scope-trades-link";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { sessionFindingText } from "@/lib/insight-review";
import { FINDING_MIN_TRADES, type SessionFinding } from "@/lib/insights";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { plural } from "@/lib/risk-rule-format";
import { windowText } from "@/lib/trading-session";
import { cn } from "@/lib/utils";

type Compared = SessionFinding & { difference: number };

const isCompared = (session: SessionFinding): session is Compared =>
	session.difference !== null;

function SessionRow({
	session,
	currency,
}: {
	session: Compared;
	currency: string;
}) {
	const { formatMoney } = useMoney();
	const { difference } = session;
	const search = drillDownSearch(ChartGroup.Session, session.key);
	return (
		<li className="py-2 text-sm">
			<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
				<span>
					<span className="font-medium">{session.name}</span>
					<span className="text-muted-foreground">
						{` ${session.window ? windowText(session.window) : "All other times"}, `}
						<ScopeTradesLink search={search}>
							{plural(session.count, "trade")}
						</ScopeTradesLink>
						{`, average ${formatMoney(session.avgPnl, currency)}`}
					</span>
				</span>
				<span className="flex items-center gap-3">
					<span
						className={cn(
							"tabular-nums",
							METRIC_TONE_CLASS[toneOf(difference)],
						)}
					>
						{`${formatMoney(difference, currency, { signed: true })} per trade`}
					</span>
					<AddToReviewButton
						text={(format) => sessionFindingText(session, currency, format)}
						search={search}
					/>
				</span>
			</div>
		</li>
	);
}

export function SessionFindings({
	scope,
	sessions,
}: {
	scope: { count: number; avgPnl: number };
	sessions: SessionFinding[];
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const compared = sessions.filter(isCompared);
	const few = sessions.filter((session) => !isCompared(session));
	const fewText = few.map(({ name, count }) => `${name} (${count})`).join(", ");
	if (compared.length === 0) return null;

	return (
		<InsightSection
			title="Session findings"
			detail={
				<>
					{"The average trade of each session, against the average of all "}
					<ScopeTradesLink>
						{plural(scope.count, "closed trade")}
					</ScopeTradesLink>
					{` (${formatMoney(scope.avgPnl, currency)}).`}
				</>
			}
		>
			<ul className="mt-3 divide-y divide-border">
				{compared.map((session) => (
					<SessionRow key={session.key} session={session} currency={currency} />
				))}
			</ul>
			{few.length > 0 && (
				<p className="text-xs text-muted-foreground">
					{`Fewer than ${FINDING_MIN_TRADES} trades: ${fewText}.`}
				</p>
			)}
		</InsightSection>
	);
}
