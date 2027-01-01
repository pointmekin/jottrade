import { useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	useNavigate,
	useParams,
	useSearch,
} from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";
import { TradeDetailContent } from "@/components/journal/TradeDetailSheet";
import { TradeListNav } from "@/components/journal/trade-list-nav";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import { AccountProvider } from "@/hooks/use-shown-account";
import { useTradeAccount } from "@/hooks/use-trade-account";
import { useTradeNeighbours } from "@/hooks/use-trade-neighbours";
import type { AccountScope } from "@/lib/account-scope";
import { CATCH_UP } from "@/lib/catch-up";
import { pageTitle } from "@/lib/page-title";
import { QueryKey } from "@/lib/query-keys";
import { TRADE_SIDE_LABEL } from "@/lib/trade";
import type { TradeListSearch } from "@/lib/trade-list";
import { tradeTimeText } from "@/lib/trade-time";
import { getTradeById } from "@/server/getTrades";

/** `from` is there when a card of Catch up opened the trade. */
type TradePageSearch = TradeListSearch & { from?: typeof CATCH_UP };

export const Route = createFileRoute("/_authenticated/trades_/$tradeId")({
	// Passes the address of the list through unchanged. `tradeListOf` reads it with the rules of the list.
	validateSearch: (search: TradePageSearch): TradePageSearch => search,
	head: pageTitle("Trade"),
	component: TradePage,
});

function TradePage() {
	const navigate = useNavigate({ from: "/trades/$tradeId" });
	const { tradeId } = useParams({ from: "/_authenticated/trades_/$tradeId" });
	const { from, ...search } = useSearch({
		from: "/_authenticated/trades_/$tradeId",
	});
	const accounts = useAccounts();
	const id = Number(tradeId);
	const isValidId = Number.isInteger(id) && id > 0;
	const { scopeId } = accounts;
	const accountOf = useTradeAccount();

	const trade = useQuery({
		queryKey: [QueryKey.Trade, scopeId, id],
		queryFn: () =>
			getTradeById({ data: { portfolioId: scopeId as AccountScope, id } }),
		enabled: isValidId && scopeId !== undefined,
	});
	const neighbours = useTradeNeighbours(scopeId, isValidId ? id : 0, search);
	const { data } = trade;
	const { timeZone } = useDayClock(data?.portfolioId);
	const isLoading = accounts.isLoading || trade.isLoading;
	// The page of the list that holds this trade, which the arrows can change.
	const listSearch = neighbours.data
		? { ...search, page: neighbours.data.page }
		: search;
	const goBack = () => navigate({ to: "/trades", search: listSearch });

	return (
		<div className="app-page">
			<AppPageHeader
				title={data ? `${data.symbol} ${TRADE_SIDE_LABEL[data.side]}` : "Trade"}
				back={
					from === CATCH_UP
						? { to: "/reviews/catch-up", label: "Back to Catch up" }
						: { to: "/trades", search: listSearch, label: "Back to Trades" }
				}
				filters={
					<div className="flex min-h-[30px] items-center justify-between gap-x-3 text-sm text-muted-foreground md:-ml-2">
						<span className="min-w-0 break-words">
							{data &&
								[accountOf?.(data), tradeTimeText(data, timeZone)]
									.filter(Boolean)
									.join(", ")}
						</span>
						<TradeListNav
							neighbours={neighbours}
							onOpen={(nextId) =>
								navigate({
									params: { tradeId: String(nextId) },
									search: (prev) => prev,
								})
							}
						/>
					</div>
				}
			/>
			<main className="page-frame">
				{isLoading && <TradeSkeleton />}
				{!isLoading && data && (
					<AccountProvider
						account={accounts.accounts.find(
							(account) => account.id === data.portfolioId,
						)}
					>
						<TradeDetailContent
							trade={data}
							accountReturn={data.accountReturn}
							losingAdd={data.losingAdd}
							onDeleted={goBack}
						/>
					</AccountProvider>
				)}
				{!isLoading && !data && (
					<TradeUnavailable
						isError={accounts.isError || trade.isError}
						hasArchive={accounts.accounts.some(({ archivedAt }) => archivedAt)}
						onBack={goBack}
						onRetry={() =>
							accounts.isError ? accounts.refetch() : trade.refetch()
						}
					/>
				)}
			</main>
		</div>
	);
}

function TradeUnavailable({
	isError,
	hasArchive,
	onBack,
	onRetry,
}: {
	isError: boolean;
	hasArchive: boolean;
	onBack: () => void;
	onRetry: () => void;
}) {
	return (
		<div className="max-w-md space-y-3 pt-4 text-sm">
			<h2 className="text-base font-medium">
				{isError ? "This trade did not load" : "This trade is not here"}
			</h2>
			<p className="text-muted-foreground">
				{isError
					? "Check your connection, then try again."
					: "It was deleted, or it belongs to another account."}
				{!isError &&
					hasArchive &&
					" To read an archived account, open it in Settings, Accounts."}
			</p>
			<div className="flex flex-wrap gap-2">
				{isError && (
					<Button onClick={onRetry}>
						<RefreshCw />
						Try again
					</Button>
				)}
				<Button variant="outline" onClick={onBack}>
					Back to Trades
				</Button>
			</div>
		</div>
	);
}

function TradeSkeleton() {
	return (
		<div
			aria-hidden="true"
			className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"
		>
			<Skeleton className="h-[27.5rem] w-full rounded-lg" />
			<div className="space-y-4">
				<Skeleton className="h-[27.5rem] w-full rounded-lg" />
				<Skeleton className="h-44 w-full rounded-lg" />
			</div>
		</div>
	);
}
