import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import { useReviewQueue, useReviewQueueCount } from "@/hooks/use-review-queue";
import { authClient } from "@/lib/auth-client";
import { CATCH_UP_ROUND_SIZE } from "@/lib/catch-up";
import {
	type CatchUpStart,
	catchUpKey,
	useCatchUpStore,
} from "@/lib/catch-up-store";
import { nextDayKey } from "@/lib/date";
import { reviewRowLabel } from "@/lib/review-period";
import { plural } from "@/lib/risk-rule-format";
import { tradingDay } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import { ResultStrip } from "./result-strip";

/** A new round, and the page that the cross goes back to. */
function useStartCatchUp(from: CatchUpStart) {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	return () => {
		const { setStartedFrom, start } = useCatchUpStore.getState();
		setStartedFrom(from);
		if (session && activeAccount)
			start(catchUpKey(session.user.id, activeAccount.id));
	};
}

/** On Reviews: how much waits, and since when. Nothing waits, so nothing shows. */
export function CatchUpEntry({ className }: { className?: string }) {
	const { data } = useReviewQueue();
	const clock = useDayClock();
	const start = useStartCatchUp("/reviews");
	const oldest = data?.trades[0];
	if (!data || !oldest) return null;
	const day = tradingDay(new Date(oldest.realizedAt), clock);
	const since = reviewRowLabel(
		{ start: day, endExclusive: nextDayKey(day) },
		tradingDay(new Date(), clock),
	);
	return (
		<div className={cn("@container", className)}>
			<Link
				to="/reviews/catch-up"
				onClick={start}
				className="flex min-h-13 w-full items-center gap-3 rounded-md bg-field px-3 py-2 text-sm hover:bg-pressed"
			>
				<ResultStrip
					className="hidden shrink-0 @[16rem]:flex"
					bars={data.trades
						.slice(0, CATCH_UP_ROUND_SIZE)
						.map(({ id, netPnl }) => ({ id, result: Number(netPnl ?? 0) }))}
				/>
				<span className="min-w-0 flex-1">
					<span className="block font-medium">Catch up</span>
					<span className="block text-xs text-muted-foreground">
						{plural(data.total, "trade")} since {since}
					</span>
				</span>
				<ChevronRight
					aria-hidden
					strokeWidth={1.5}
					className="size-4 shrink-0 text-faint"
				/>
			</Link>
		</div>
	);
}

/** On Home: one line under today. No badge and no dot, because it can wait. */
export function CatchUpLine() {
	const { data: total } = useReviewQueueCount();
	const start = useStartCatchUp("/home");
	if (!total) return null;
	return (
		<Link
			to="/reviews/catch-up"
			onClick={start}
			className="mt-1 inline-flex items-center gap-1 text-base underline underline-offset-4 pointer-coarse:min-h-10"
		>
			{plural(total, "trade")} to catch up on
			<ChevronRight aria-hidden strokeWidth={1.5} className="size-4" />
		</Link>
	);
}
