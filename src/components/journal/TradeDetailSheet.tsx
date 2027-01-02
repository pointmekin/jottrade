import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Panel } from "@/components/panel";
import type { AddCheck } from "@/lib/losing-add";
import { hasOwnFills } from "@/lib/position";
import { QueryKey } from "@/lib/query-keys";
import type { AccountReturn } from "@/lib/risk-metrics";
import type { Trade } from "@/lib/trade";
import { GroupedPosition, GroupedRowNotice } from "./grouped-position";
import { PositionTimeline } from "./position-timeline";
import { SimilarTrades } from "./similar-trades";
import { TradeChart } from "./trade-chart";
import { TradeFacts } from "./trade-facts";
import { TradeImages } from "./trade-images";
import { TradeMistakes } from "./trade-mistakes";
import { TradePlaybookCheck } from "./trade-playbook-check";
import { TradeRating } from "./trade-rating";
import { TradeResult } from "./trade-result";
import { TradeReviewAnnotation } from "./trade-review-annotation";
import { TradeRiskDetails } from "./trade-risk-details";
import { TradeRules } from "./trade-rule-check";
import { TradeStrategy } from "./trade-strategy";
import { TradeTags } from "./trade-tags";

/** What happened on the left, and what the trader says about it on the right. Below 1024px, one column with the note after the chart. */
export function TradeDetailContent({
	trade,
	accountReturn,
	losingAdd,
	onDeleted,
}: {
	trade: Trade & { portfolioId: number };
	accountReturn: AccountReturn;
	losingAdd: AddCheck | null;
	onDeleted: () => void;
}) {
	const queryClient = useQueryClient();
	const [reviewBar, setReviewBar] = useState<HTMLElement | null>(null);
	const refreshTrade = () => {
		queryClient.invalidateQueries({ queryKey: [QueryKey.Trades] });
		queryClient.invalidateQueries({ queryKey: [QueryKey.Trade] });
	};
	return (
		<>
			<div
				key={trade.id}
				className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]"
			>
				<div className="min-w-0">
					<GroupedRowNotice trade={trade} />
					<div className="rounded-lg bg-card p-4">
						<TradeResult trade={trade} />
						<TradeChart trade={trade} className="mt-5" />
					</div>
				</div>
				<aside
					aria-label="Your journal"
					className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1"
				>
					<Panel title="Your journal">
						<TradeReviewAnnotation
							tradeId={trade.id}
							reviewBar={reviewBar}
							hasTitle
						>
							<TradeMistakes
								key={`mistake-${trade.id}`}
								trade={trade}
								isShort
							/>
							<TradeRating key={`rating-${trade.id}`} trade={trade} />
							<TradeTags trade={trade} />
						</TradeReviewAnnotation>
					</Panel>
					<TradeImages trade={trade} onChange={refreshTrade} />
					<Panel title="Strategy and rules" className="space-y-3">
						<TradeStrategy trade={trade} />
						<TradePlaybookCheck tradeId={trade.id} />
						<TradeRules trade={trade} />
					</Panel>
				</aside>
				<div className="min-w-0 space-y-4">
					<TradeFacts
						trade={trade}
						accountReturn={accountReturn}
						losingAdd={losingAdd}
						onDeleted={onDeleted}
					/>
					{hasOwnFills(trade) && (
						<PositionTimeline trade={trade}>
							<GroupedPosition trade={trade} onUngrouped={onDeleted} />
						</PositionTimeline>
					)}
					<TradeRiskDetails trade={trade} />
					<SimilarTrades trade={trade} />
				</div>
			</div>
			<div
				ref={setReviewBar}
				className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 mt-4 ml-auto min-h-13 rounded-xl bg-popover px-4 py-2.5 shadow-lg ring-1 ring-border empty:hidden md:bottom-4 lg:w-[22rem]"
			/>
		</>
	);
}
