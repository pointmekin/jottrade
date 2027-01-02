import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Copy, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import { AccountProvider } from "@/hooks/use-shown-account";
import { useTradeAccount } from "@/hooks/use-trade-account";
import { useTradeNeighbours } from "@/hooks/use-trade-neighbours";
import type { AccountScope } from "@/lib/account-scope";
import type { JournalSearch } from "@/lib/journal-search";
import { ChartSize } from "@/lib/price-chart";
import { QueryKey } from "@/lib/query-keys";
import { TRADE_SIDE_LABEL, type Trade } from "@/lib/trade";
import { toTradeListSearch } from "@/lib/trade-list";
import { tradeTimeText } from "@/lib/trade-time";
import { getTradeById } from "@/server/getTrades";
import { DuplicateTradeButton } from "./duplicate-trade-button";
import { TradeChart } from "./trade-chart";
import { TradeFactList } from "./trade-facts";
import { TradeListNav } from "./trade-list-nav";
import { TradeMistakes } from "./trade-mistakes";
import { TradeRating } from "./trade-rating";
import { TradeResult } from "./trade-result";
import { TradeReviewAnnotation } from "./trade-review-annotation";

/** The note saves when its box loses focus, so this must run before the box goes away. */
const leaveNote = () => {
	if (document.activeElement instanceof HTMLElement)
		document.activeElement.blur();
};

function useEscape(onEscape: () => void) {
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			// An open menu or dialog takes the key first.
			if (event.key === "Escape" && !event.defaultPrevented) onEscape();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [onEscape]);
}

type PanelTrade = Trade & { portfolioId: number };

function PanelContent({
	trade,
	search,
}: {
	trade: PanelTrade;
	search: JournalSearch;
}) {
	const { timeZone } = useDayClock(trade.portfolioId);
	const [reviewBar, setReviewBar] = useState<HTMLElement | null>(null);
	return (
		<div className="flex flex-1 flex-col gap-6">
			<div>
				<TradeResult trade={trade} />
				<p className="text-sm text-muted-foreground">
					{tradeTimeText(trade, timeZone)}
				</p>
			</div>
			<TradeChart trade={trade} size={ChartSize.Panel} />
			<TradeReviewAnnotation tradeId={trade.id} reviewBar={reviewBar} />
			<TradeMistakes key={`mistake-${trade.id}`} trade={trade} isShort />
			<TradeRating key={`rating-${trade.id}`} trade={trade} />
			<TradeFactList trade={trade} />
			<div className="sticky bottom-0 z-1 -mx-5 mt-auto flex items-end gap-2 bg-card/90 px-5 py-3 backdrop-blur-sm">
				<div ref={setReviewBar} className="min-w-0 flex-1" />
				<Button asChild variant="outline">
					<Link
						to="/trades/$tradeId"
						params={{ tradeId: String(trade.id) }}
						search={toTradeListSearch(search)}
					>
						Open trade
					</Link>
				</Button>
			</div>
		</div>
	);
}

function PanelProblem({
	isError,
	onRetry,
}: {
	isError: boolean;
	onRetry: () => void;
}) {
	if (!isError)
		return (
			<p className="text-sm text-muted-foreground">
				This trade was deleted, or it belongs to another account.
			</p>
		);
	return (
		<div role="alert" className="space-y-3 text-sm">
			<p className="text-muted-foreground">This trade did not load.</p>
			<Button variant="outline" onClick={onRetry}>
				Retry
			</Button>
		</div>
	);
}

/** One trade next to the list: read it, write the note, go to the next one. */
export function TradePanel({
	tradeId,
	scopeId,
	search,
	listedTrade,
	onOpen,
	onClose,
}: {
	tradeId: number;
	/** One account, or all accounts together. */
	scopeId: AccountScope;
	search: JournalSearch;
	/** The trade as the list has it, so the panel does not blink between two trades. */
	listedTrade?: PanelTrade;
	onOpen: (tradeId: number, position?: number) => void;
	onClose: () => void;
}) {
	const { accounts } = useAccounts();
	const accountOf = useTradeAccount();
	const query = useQuery({
		queryKey: [QueryKey.Trade, scopeId, tradeId],
		queryFn: () =>
			getTradeById({ data: { portfolioId: scopeId, id: tradeId } }),
	});
	const neighbours = useTradeNeighbours(scopeId, tradeId, search);
	const close = () => {
		leaveNote();
		onClose();
	};
	useEscape(close);
	const trade = query.data === undefined ? listedTrade : query.data;

	return (
		<aside
			aria-label="Trade"
			className="@container sticky top-[var(--panel-top)] flex h-[calc(100dvh-var(--panel-top)-1rem)] w-[clamp(24rem,38%,38rem)] shrink-0 animate-in flex-col overflow-y-auto rounded-lg border border-border bg-card px-5 duration-300 ease-smooth fade-in slide-in-from-right-4"
		>
			<div className="sticky top-0 z-1 flex min-h-14 items-center gap-1 bg-card text-sm">
				<h2 className="mr-auto min-w-0 truncate text-lg font-medium">
					{trade && (
						<>
							{trade.symbol}{" "}
							<span className="font-normal text-muted-foreground">
								{TRADE_SIDE_LABEL[trade.side]}
							</span>
						</>
					)}
				</h2>
				<TradeListNav
					neighbours={neighbours}
					onOpen={(id, position) => {
						leaveNote();
						onOpen(id, position);
					}}
				/>
				{trade && (
					<DuplicateTradeButton
						trade={trade}
						variant="ghost"
						size="icon"
						aria-label="Duplicate"
						title="Duplicate"
					>
						<Copy strokeWidth={1.5} />
					</DuplicateTradeButton>
				)}
				<Button
					variant="ghost"
					size="icon"
					aria-label="Close trade"
					className="-mr-2"
					onClick={close}
				>
					<X strokeWidth={1.5} />
				</Button>
			</div>
			{trade && (
				<AccountProvider
					account={accounts.find(({ id }) => id === trade.portfolioId)}
				>
					{accountOf && (
						<p className="mb-3 text-sm break-words text-muted-foreground">
							{accountOf(trade)}
						</p>
					)}
					<PanelContent key={trade.id} trade={trade} search={search} />
				</AccountProvider>
			)}
			{!trade && query.isLoading && (
				<div aria-busy="true" className="space-y-6">
					<Skeleton className="h-16 w-full" />
					<Skeleton className="h-24 w-full" />
					<Skeleton className="h-40 w-full" />
				</div>
			)}
			{!trade && !query.isLoading && (
				<PanelProblem
					isError={query.isError}
					onRetry={() => void query.refetch()}
				/>
			)}
		</aside>
	);
}
