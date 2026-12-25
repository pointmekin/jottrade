import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useWasOpened } from "@/hooks/use-was-opened";
import { QueryKey } from "@/lib/query-keys";
import type { AccountReturn } from "@/lib/risk-metrics";
import { plural } from "@/lib/risk-rule-format";
import type { Trade } from "@/lib/trade";
import { hasPriceLine } from "@/lib/trade-story";
import { cn } from "@/lib/utils";
import { GroupedPosition, GroupedRowNotice } from "./grouped-position";
import { PositionTimeline } from "./position-timeline";
import { SimilarTrades } from "./similar-trades";
import { TradeChart } from "./trade-chart";
import { TradeFacts } from "./trade-facts";
import { TradeImages } from "./trade-images";
import { TradeMistakes } from "./trade-mistakes";
import { TradePlaybookCheck } from "./trade-playbook-check";
import { TradeResult } from "./trade-result";
import { TradeReviewAnnotation } from "./trade-review-annotation";
import { TradeRiskDetails } from "./trade-risk-details";
import { TradeRules } from "./trade-rule-check";
import { TradeTags } from "./trade-tags";

type OwnedTrade = Trade & { portfolioId: number };

interface TradeDetailContentProps {
	trade: OwnedTrade;
	accountReturn: AccountReturn;
	/** Kept by the page, so the arrows to other trades keep the choice. Null before a choice. */
	isMoreOpen: boolean | null;
	onMoreOpenChange: (isOpen: boolean) => void;
	onDeleted: () => void;
}

/** The result, then the note, then the facts. The rest opens from one line, and is open when there is no price line to look at. */
export function TradeDetailContent({
	trade,
	accountReturn,
	isMoreOpen,
	onMoreOpenChange,
	onDeleted,
}: TradeDetailContentProps) {
	return (
		<div
			key={trade.id}
			className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:grid-rows-[auto_1fr]"
		>
			<div className="min-w-0">
				<GroupedRowNotice trade={trade} />
				<TradeResult trade={trade} />
				<TradeChart trade={trade} className="mt-6" />
			</div>
			<aside
				aria-label="Your journal"
				className="min-w-0 space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1"
			>
				<div className="space-y-3">
					<TradeReviewAnnotation tradeId={trade.id} />
					<TradeMistakes key={`mistake-${trade.id}`} trade={trade} />
					<TradeTags trade={trade} />
				</div>
				<div>
					<TradePlaybookCheck tradeId={trade.id} />
					<TradeRules trade={trade} />
				</div>
				<TradeFacts
					trade={trade}
					accountReturn={accountReturn}
					onDeleted={onDeleted}
				/>
			</aside>
			<TradeMore
				trade={trade}
				choice={isMoreOpen}
				onOpenChange={onMoreOpenChange}
				onUngrouped={onDeleted}
			/>
		</div>
	);
}

function moreLabel(trade: Trade) {
	const count = trade.screenshots?.length ?? 0;
	const screenshots = count ? plural(count, "screenshot") : "screenshots";
	return `Fills, original risk plan, similar trades and ${screenshots}`;
}

function TradeMore({
	trade,
	choice,
	onOpenChange,
	onUngrouped,
}: {
	trade: OwnedTrade;
	choice: boolean | null;
	onOpenChange: (isOpen: boolean) => void;
	onUngrouped: () => void;
}) {
	const queryClient = useQueryClient();
	const panelId = useId();
	// Read once per trade: a new stop or exit gives a price line, and must not close the form in use.
	const [isOpenByDefault] = useState(!hasPriceLine(trade));
	const isOpen = choice ?? isOpenByDefault;
	const wasOpened = useWasOpened(isOpen);
	const refreshTrade = () => {
		queryClient.invalidateQueries({ queryKey: [QueryKey.Trades] });
		queryClient.invalidateQueries({ queryKey: [QueryKey.Trade] });
	};
	return (
		<div className="min-w-0">
			<button
				type="button"
				aria-expanded={isOpen}
				aria-controls={panelId}
				onClick={() => onOpenChange(!isOpen)}
				className="flex min-h-[30px] items-center gap-1.5 rounded-md text-left text-sm text-muted-foreground hover:text-foreground pointer-coarse:min-h-10"
			>
				{moreLabel(trade)}
				<ChevronDown
					aria-hidden
					strokeWidth={1.5}
					className={cn("size-4 shrink-0", isOpen && "rotate-180")}
				/>
			</button>
			<div id={panelId} hidden={!isOpen}>
				{wasOpened && (
					<div className="mt-4 grid gap-x-10 gap-y-8 xl:grid-cols-2">
						<div className="min-w-0 space-y-4">
							<GroupedPosition trade={trade} onUngrouped={onUngrouped} />
							<PositionTimeline trade={trade} />
						</div>
						<TradeRiskDetails trade={trade} />
						<SimilarTrades trade={trade} />
						<TradeImages trade={trade} onChange={refreshTrade} />
					</div>
				)}
			</div>
		</div>
	);
}
