import { SectionHeading } from "@/components/section-heading";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useClockOf } from "@/hooks/use-day-clock";
import {
	useDeletedTrades,
	useDeleteForGood,
	useRestoreTrade,
} from "@/hooks/use-deleted-trades";
import { useMoney } from "@/hooks/use-money";
import { wallClock } from "@/lib/date";
import { TRADE_SIDE_LABEL } from "@/lib/trade";
import {
	type DeletedTrade,
	daysLeftText,
	TRADE_BIN_DAYS,
	tradeName,
} from "@/lib/trade-bin";

function DeleteNow({
	trade,
	isBusy,
	onConfirm,
}: {
	trade: DeletedTrade;
	isBusy: boolean;
	onConfirm: () => void;
}) {
	return (
		<AlertDialog>
			<AlertDialogTrigger asChild>
				<Button
					variant="destructive-outline"
					disabled={isBusy}
					aria-label={`Delete now: ${tradeName(trade)}`}
				>
					Delete now
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{`Delete the ${tradeName(trade)} for good?`}</AlertDialogTitle>
					<AlertDialogDescription>
						The trade goes away with its note, tags and screenshots. You cannot
						undo this.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={onConfirm}>
						Delete for good
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

function DeletedTradeRow({
	trade,
	timeZone,
}: {
	trade: DeletedTrade;
	timeZone: string;
}) {
	const { formatMoney } = useMoney();
	const restore = useRestoreTrade();
	const deleteForGood = useDeleteForGood();
	const isBusy = restore.isPending || deleteForGood.isPending;
	const { month, day, year } = wallClock(new Date(trade.entryDate), timeZone);
	return (
		<li className="flex flex-wrap items-center gap-x-2 gap-y-2 py-2 text-sm">
			<div className="min-w-0 grow basis-60">
				<p className="break-words">
					{trade.symbol} {TRADE_SIDE_LABEL[trade.side]}
					<span className="ml-3 tabular-nums">
						{trade.netPnl === null
							? "Open"
							: formatMoney(Number(trade.netPnl), trade.currency, {
									signed: true,
								})}
					</span>
				</p>
				<p className="break-words text-muted-foreground">
					{`${month} ${day}, ${year}, ${trade.accountName}. ${daysLeftText(new Date(trade.deletedAt))}.`}
				</p>
			</div>
			<div className="flex gap-2">
				<Button
					variant="outline"
					disabled={isBusy}
					aria-label={`Restore: ${tradeName(trade)}`}
					onClick={() => restore.mutate(trade)}
				>
					Restore
				</Button>
				<DeleteNow
					trade={trade}
					isBusy={isBusy}
					onConfirm={() => deleteForGood.mutate(trade)}
				/>
			</div>
		</li>
	);
}

/** The trades of every account that the trader deleted in the last 30 days. */
export function DeletedTrades() {
	const { data: trades, isError, isPending, refetch } = useDeletedTrades();
	const clockOf = useClockOf();
	return (
		<section
			aria-label="Deleted trades"
			className="space-y-3 rounded-lg bg-card p-4"
		>
			<SectionHeading title="Deleted trades" />
			<p className="max-w-prose text-sm text-muted-foreground">
				{`A trade that you delete stays here for ${TRADE_BIN_DAYS} days, with its note, tags, fills and screenshots.`}
			</p>
			{isPending && (
				<div className="space-y-2">
					<output className="sr-only">Loading deleted trades</output>
					<Skeleton className="h-9 w-full" />
				</div>
			)}
			{isError && (
				<div role="alert" className="flex items-center gap-3 text-sm">
					<span className="text-warning">
						Your deleted trades did not load.
					</span>
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						Try again
					</Button>
				</div>
			)}
			{trades?.length === 0 && <p className="text-sm">No deleted trades.</p>}
			{trades && trades.length > 0 && (
				<ul className="max-h-96 divide-y divide-border overflow-y-auto">
					{trades.map((trade) => (
						<DeletedTradeRow
							key={trade.id}
							trade={trade}
							timeZone={clockOf(trade).timeZone}
						/>
					))}
				</ul>
			)}
		</section>
	);
}
