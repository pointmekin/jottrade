import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { JournalIntent } from "@/lib/journal-search";

function ListMessage({
	title,
	children,
	actions,
	isAlert = false,
}: {
	title: string;
	children: ReactNode;
	actions?: ReactNode;
	isAlert?: boolean;
}) {
	return (
		<div
			role={isAlert ? "alert" : undefined}
			className="max-w-md space-y-1 pt-6 text-sm"
		>
			<h2 className="text-base font-medium">{title}</h2>
			<p className="text-muted-foreground">{children}</p>
			{actions && <div className="flex flex-wrap gap-2 pt-3">{actions}</div>}
		</div>
	);
}

type RetryProps = { isRetrying: boolean; onRetry: () => void };

export function ListFailed({ isRetrying, onRetry }: RetryProps) {
	return (
		<ListMessage
			isAlert
			title="Your trades did not load"
			actions={
				// Not `disabled`, which would drop the focus of a keyboard user.
				<Button aria-disabled={isRetrying} onClick={onRetry}>
					{isRetrying ? "Loading…" : "Retry"}
				</Button>
			}
		>
			Your account, period and filters are kept. Check your connection, then try
			again.
		</ListMessage>
	);
}

/** The list stays, because the last answer is still useful. */
export function ListOutdated({ isRetrying, onRetry }: RetryProps) {
	return (
		<p role="alert" className="py-1 text-sm text-warning">
			The last refresh failed. These trades can be out of date.{" "}
			<Button
				variant="link"
				className="h-auto px-0 pointer-coarse:h-auto pointer-coarse:px-0"
				aria-disabled={isRetrying}
				onClick={onRetry}
			>
				{isRetrying ? "Loading…" : "Retry"}
			</Button>
		</p>
	);
}

export function NoTradesYet() {
	return (
		<ListMessage
			title="No trades yet"
			actions={
				<>
					<Button asChild>
						<Link to="/settings/brokers">Connect a broker</Link>
					</Button>
					<Button asChild variant="outline">
						<Link to="/trades" search={{ intent: JournalIntent.Log }}>
							Log a trade
						</Link>
					</Button>
				</>
			}
		>
			Connect Exness or Binance, and your trades show here after the first sync.
			You can also import a CSV file or log a trade by hand.
		</ListMessage>
	);
}

export function NoMatches({
	onClearFilters,
	onShowAllTime,
}: {
	/** Set when a filter is on. */
	onClearFilters?: () => void;
	/** Set when the list does not show all time. */
	onShowAllTime?: () => void;
}) {
	return (
		<ListMessage
			title={
				onClearFilters
					? "No trades match these filters"
					: "No trades in this period"
			}
			actions={
				<>
					{onClearFilters && (
						<Button variant="outline" onClick={onClearFilters}>
							Clear filters
						</Button>
					)}
					{onShowAllTime && (
						<Button variant="outline" onClick={onShowAllTime}>
							Show all time
						</Button>
					)}
				</>
			}
		>
			{onClearFilters
				? "Remove a filter to see more trades."
				: "Choose more days to see older trades."}
		</ListMessage>
	);
}
