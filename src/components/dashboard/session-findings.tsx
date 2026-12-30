import { AddToReviewButton } from "@/components/dashboard/add-to-review-button";
import { ScopeTradesLink } from "@/components/scope-trades-link";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { hourLabel } from "@/lib/date";
import { sessionFindingText } from "@/lib/insight-review";
import {
	FINDING_MIN_TRADES,
	INSIGHT_FOOTER,
	type SessionFinding,
} from "@/lib/insights";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";

function SessionRow({
	session,
	currency,
}: {
	session: SessionFinding;
	currency: string;
}) {
	const { formatMoney } = useMoney();
	const { difference } = session;
	const search = drillDownSearch(ChartGroup.Session, session.session);
	return (
		<li className="py-2 text-sm">
			<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
				<span>
					<span className="font-medium">{session.name}</span>
					<span className="text-muted-foreground">
						{` · ${hourLabel(session.fromHour)}–${hourLabel(session.toHour)} UTC · `}
						{session.count > 0 ? (
							<ScopeTradesLink search={search}>
								{plural(session.count, "trade")}
							</ScopeTradesLink>
						) : (
							"0 trades"
						)}
						{session.count > 0 &&
							` · avg ${formatMoney(session.avgPnl, currency)}`}
					</span>
				</span>
				{difference === null ? (
					<span className="text-xs text-muted-foreground">
						{`Not enough trades (${session.count} of ${FINDING_MIN_TRADES})`}
					</span>
				) : (
					<span className="flex items-center gap-3">
						<span className="tabular-nums">
							{`${formatMoney(difference, currency, { signed: true })} per trade`}
						</span>
						<AddToReviewButton
							text={(format) =>
								sessionFindingText({ ...session, difference }, currency, format)
							}
							search={search}
						/>
					</span>
				)}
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
	if (scope.count === 0) return null;

	return (
		<div>
			<p className="text-sm font-medium">Session findings</p>
			<p className="mt-1 text-xs text-muted-foreground">
				{
					"Avg net P&L per closed trade in the session (by entry time, UTC), minus the avg of all "
				}
				<ScopeTradesLink>{plural(scope.count, "closed trade")}</ScopeTradesLink>
				{` in scope (${formatMoney(scope.avgPnl, currency)}). A session needs ${FINDING_MIN_TRADES} closed trades.`}
			</p>
			<ul className="mt-3 divide-y divide-border">
				{sessions.map((session) => (
					<SessionRow
						key={session.session}
						session={session}
						currency={currency}
					/>
				))}
			</ul>
			<p className="mt-3 text-xs text-muted-foreground">{INSIGHT_FOOTER}</p>
		</div>
	);
}
