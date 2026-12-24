import { useQuery } from "@tanstack/react-query";
import {
	createFileRoute,
	useNavigate,
	useParams,
} from "@tanstack/react-router";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { AppPageHeader } from "@/components/app-page-header";
import { OpenPositionSummary } from "@/components/broker/open-position-summary";
import { TradeDetailContent } from "@/components/journal/TradeDetailSheet";
import { TradeReturns } from "@/components/journal/trade-returns";
import { MetricCardSkeleton } from "@/components/metric-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { MetricVariant } from "@/lib/metric";
import { QueryKey } from "@/lib/query-keys";
import {
	TRADE_SIDE_LABEL,
	TRADE_STATUS_LABEL,
	type Trade,
	TradeStatus,
} from "@/lib/trade";
import { getTradeById } from "@/server/getTrades";

export const Route = createFileRoute("/_authenticated/trades_/$tradeId")({
	component: JournalEntryPage,
});

function formatEntryDate(value: Date) {
	return new Date(value).toLocaleString("en-US", {
		dateStyle: "medium",
		timeStyle: "short",
	});
}

function tradeMeta(trade: Trade) {
	return [
		TRADE_SIDE_LABEL[trade.side],
		trade.status ? TRADE_STATUS_LABEL[trade.status] : "Unspecified status",
		formatEntryDate(trade.entryDate),
	].join(", ");
}

function JournalEntryPage() {
	const navigate = useNavigate({ from: "/trades/$tradeId" });
	const { tradeId } = useParams({ from: "/_authenticated/trades_/$tradeId" });
	const { activeAccount } = useAccounts();
	const id = Number(tradeId);
	const isValidId = Number.isInteger(id) && id > 0;
	const portfolioId = activeAccount?.id;

	const { data, isLoading, isError, refetch } = useQuery({
		queryKey: [QueryKey.Trade, portfolioId, id],
		queryFn: () =>
			getTradeById({ data: { portfolioId: portfolioId as number, id } }),
		enabled: isValidId && portfolioId !== undefined,
	});
	const goBack = () => navigate({ to: "/trades" });

	return (
		<div className="app-page">
			<AppPageHeader
				title={data?.symbol ?? "Trade"}
				back={{ to: "/trades", label: "Back to Trades" }}
			/>
			<main className="page-frame max-w-3xl">
				{isLoading && <JournalEntrySkeleton />}
				{!isLoading && !data && (
					<EntryUnavailable
						isError={isError}
						onBack={goBack}
						onRetry={() => refetch()}
					/>
				)}
				{!isLoading && data && (
					<>
						<p className="mb-4 text-sm text-muted-foreground">
							{tradeMeta(data)}
						</p>
						{data.status === TradeStatus.Open && (
							<OpenPositionSummary trade={data} />
						)}
						<TradeReturns trade={data} accountReturn={data.accountReturn} />
						<TradeDetailContent trade={data} onDeleted={goBack} />
					</>
				)}
			</main>
		</div>
	);
}

function BackButton({ onClick }: { onClick: () => void }) {
	return (
		<Button variant="ghost" onClick={onClick}>
			<ArrowLeft className="h-4 w-4" />
			Back to Trades
		</Button>
	);
}

function EntryUnavailable({
	isError,
	onBack,
	onRetry,
}: {
	isError: boolean;
	onBack: () => void;
	onRetry: () => void;
}) {
	return (
		<div className="rounded-lg border bg-card flex min-h-56 flex-col items-center justify-center gap-3 p-6 text-center">
			<h2 className="text-base font-medium text-foreground">
				{isError
					? "This journal entry could not be loaded"
					: "Journal entry not found"}
			</h2>
			<p className="max-w-md text-sm text-muted-foreground">
				{isError
					? "The entry may have been removed or is temporarily unavailable."
					: "This entry may have been removed, or you may not have access to it."}
			</p>
			<div className="flex flex-wrap justify-center gap-2">
				<BackButton onClick={onBack} />
				{isError && (
					<Button variant="ghost" onClick={onRetry}>
						<RefreshCw className="h-4 w-4" />
						Try again
					</Button>
				)}
			</div>
		</div>
	);
}

function JournalEntrySkeleton() {
	return (
		<div aria-hidden="true">
			<div className="flex flex-wrap items-end gap-x-12 gap-y-5">
				<div>
					<Skeleton className="h-4 w-16" />
					<Skeleton className="mt-3 h-10 w-44" />
				</div>
				<div className="grid grid-cols-2 gap-x-8">
					<MetricCardSkeleton variant={MetricVariant.Cell} />
					<MetricCardSkeleton variant={MetricVariant.Cell} />
				</div>
			</div>
			<div className="page-section space-y-5">
				<Skeleton className="h-5 w-20" />
				<Skeleton className="h-4 w-32" />
				<Skeleton className="h-32 w-full" />
				<Skeleton className="h-9 w-32" />
			</div>
		</div>
	);
}
