import { useDayClock } from "@/hooks/use-day-clock";
import { useMoney } from "@/hooks/use-money";
import { zoneName } from "@/lib/csv-format";
import type { FileRow } from "@/lib/csv-rows";
import type { BrokerTrade } from "@/lib/import-batch";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { TRADE_SIDE_LABEL, type TradeSide } from "@/lib/trade";

const clockIn = (timeZone: string) =>
	new Intl.DateTimeFormat("en-US", {
		dateStyle: "medium",
		timeStyle: "short",
		hourCycle: "h23",
		timeZone,
	});

function TradeAsRead({
	trade,
	currency,
	timeOf,
}: {
	trade: BrokerTrade;
	currency: string;
	timeOf: (instant: string) => string;
}) {
	const { formatMoney } = useMoney();
	const { symbol, side, quantity, entryDate, entryPrice, exitDate } = trade;
	return (
		<>
			<p className="flex flex-wrap justify-between gap-x-4">
				<span>
					{TRADE_SIDE_LABEL[side as TradeSide]} {Number(quantity)} {symbol}
				</span>
				<span className="tabular-nums">
					{trade.netPnl === null
						? "Open"
						: formatMoney(Number(trade.netPnl), currency, { signed: true })}
				</span>
			</p>
			<p className="text-xs text-muted-foreground tabular-nums">
				{`${timeOf(entryDate)} at ${formatInstrumentPrice(entryPrice, symbol)}`}
				{exitDate &&
					`, closed ${timeOf(exitDate)} at ${formatInstrumentPrice(trade.exitPrice, symbol)}`}
			</p>
		</>
	);
}

/** The first rows of the file as JotTrade reads them, to compare with the platform. */
export function CsvFirstRows({
	rows,
	portfolioId,
	currency,
}: {
	rows: FileRow[];
	portfolioId: number;
	currency: string;
}) {
	const { timeZone } = useDayClock(portfolioId);
	const clock = clockIn(timeZone);
	const timeOf = (instant: string) => clock.format(new Date(instant));
	return (
		<section
			aria-label="The first rows"
			className="space-y-3 rounded-lg bg-side p-4 text-sm"
		>
			<div>
				<h3 className="font-medium">The first rows, as JotTrade reads them</h3>
				<p className="text-xs text-muted-foreground">
					{`Times in ${zoneName(timeZone)}, as in your journal. Compare one trade with your platform.`}
				</p>
			</div>
			<ul className="divide-y divide-border">
				{rows.map(({ rowNumber, record, issues, hints, leftOut }) => (
					<li key={rowNumber} className="py-2">
						{record?.kind === "trades" && (
							<TradeAsRead trade={record} currency={currency} timeOf={timeOf} />
						)}
						{leftOut && (
							<p className="text-muted-foreground">
								Row {rowNumber} is left out.
							</p>
						)}
						{issues.map(({ column, message }) => (
							<p key={`${column}-${message}`} className="text-warning">
								Row {rowNumber}, {column}: {message}
							</p>
						))}
						{hints?.map((hint) => (
							<p key={hint} className="text-xs text-warning">
								{hint}
							</p>
						))}
					</li>
				))}
			</ul>
		</section>
	);
}
