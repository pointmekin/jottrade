import { AddToReviewButton } from "@/components/dashboard/add-to-review-button";
import { ScopeTradesLink } from "@/components/scope-trades-link";
import { useCurrency } from "@/hooks/use-currency";
import { formatMoney } from "@/lib/currency";
import { tagFindingText } from "@/lib/insight-review";
import {
	FINDING_MIN_TRADES,
	INSIGHT_FOOTER,
	type TagFinding,
} from "@/lib/insights";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";

function TagRow({ tag }: { tag: TagFinding }) {
	const currency = useCurrency();
	const search = drillDownSearch(ChartGroup.Tag, tag.key);
	return (
		<li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm">
			<span>
				<span className="font-medium">{tag.name}</span>
				<span className="text-muted-foreground">
					{" · "}
					<ScopeTradesLink search={search}>
						{plural(tag.count, "trade")}
					</ScopeTradesLink>
					{` · avg ${formatMoney(tag.avgPnl, currency)}`}
				</span>
			</span>
			{tag.difference === null ? (
				<span className="text-xs text-muted-foreground">
					{`Not enough trades (${tag.count} of ${FINDING_MIN_TRADES})`}
				</span>
			) : (
				<span className="flex items-center gap-3">
					<span className="tabular-nums">
						{`${formatMoney(tag.difference, currency, { signed: true })} per trade`}
					</span>
					<AddToReviewButton
						text={tagFindingText(
							{ ...tag, difference: tag.difference },
							currency,
						)}
						search={search}
					/>
				</span>
			)}
		</li>
	);
}

export function TagFindings({
	scope,
	tags,
}: {
	scope: { count: number; avgPnl: number };
	tags: TagFinding[];
}) {
	const currency = useCurrency();
	if (tags.length === 0) return null;

	return (
		<div>
			<p className="text-sm font-medium">Tag findings</p>
			<p className="mt-1 text-xs text-muted-foreground">
				{"Avg net P&L per closed trade with the tag, minus the avg of all "}
				<ScopeTradesLink>{plural(scope.count, "closed trade")}</ScopeTradesLink>
				{` in scope (${formatMoney(scope.avgPnl, currency)}). A tag needs ${FINDING_MIN_TRADES} closed trades.`}
			</p>
			<ul className="mt-3 divide-y divide-border">
				{tags.map((tag) => (
					<TagRow key={tag.key} tag={tag} />
				))}
			</ul>
			<p className="mt-3 text-xs text-muted-foreground">{INSIGHT_FOOTER}</p>
		</div>
	);
}
