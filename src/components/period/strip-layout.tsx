import type { ReactNode } from "react";
import type { DailyResultsQuery } from "@/hooks/use-daily-results";
import { plural } from "@/lib/risk-rule-format";

/** Under the page bar: the dates, the bars, the short buttons. On a phone the bars take a row of their own. */
export function StripLayout({
	dates,
	status,
	track,
	buttons,
}: {
	dates: ReactNode;
	status: ReactNode;
	track: ReactNode;
	buttons?: ReactNode;
}) {
	return (
		<section
			aria-label="Period"
			className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 bg-background px-4 pt-1 pb-3 md:sticky md:top-14 md:z-10 md:grid-cols-[9.25rem_minmax(0,1fr)_9.75rem] md:px-7 md:pr-6"
		>
			<div className="min-w-0">
				{dates}
				<div className="text-xs text-muted-foreground">{status}</div>
			</div>
			<div className="order-last col-span-2 min-w-0 md:order-none md:col-span-1">
				{track}
			</div>
			<div className="justify-self-end">{buttons}</div>
		</section>
	);
}

/** The number of trades in the chosen days, or why it is missing. */
export function StripStatus({
	query,
	trades,
}: {
	query: DailyResultsQuery;
	trades?: number;
}) {
	if (query.isError)
		return (
			<span role="alert">
				Results did not load.{" "}
				<button
					type="button"
					className="text-foreground underline underline-offset-4"
					onClick={query.retry}
				>
					Try again
				</button>
			</span>
		);
	if (query.isLoading)
		return <span className="max-md:sr-only">Loading trades</span>;
	if (trades === undefined) return null;
	return <span className="max-md:sr-only">{plural(trades, "trade")}</span>;
}
