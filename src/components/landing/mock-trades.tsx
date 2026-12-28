import { StripBars } from "@/components/period/strip-bars";
import { MonthLabels, Selection } from "@/components/period/strip-marks";
import { Button } from "@/components/ui/button";
import { groupBy } from "@/lib/group-by";
import {
	LAST_TRADES,
	type ListedTrade,
	SAMPLE_DAYS,
	SAMPLE_RESULTS,
	SAMPLE_TODAY,
	SAMPLE_TRADES,
	sumOf,
	tradesIn,
} from "@/lib/landing-sample";
import { rangeLabel } from "@/lib/period-strip";
import { plural } from "@/lib/risk-rule-format";
import { TRADE_SIDE_LABEL } from "@/lib/trade";
import { rText } from "@/lib/trade-story";
import { MockSidebar, Picture, Result } from "./mock-parts";
import { signed } from "./values";

const SHOWN_DAYS = { from: "2026-10-01", to: SAMPLE_TODAY };
const DEPOSIT = 10_000;
const DAY_NAME = new Intl.DateTimeFormat("en-US", {
	timeZone: "UTC",
	weekday: "short",
	month: "short",
	day: "numeric",
});

const dayName = (day: string) =>
	DAY_NAME.format(new Date(`${day}T00:00:00Z`)).replace(",", "");

const COLUMNS =
	"grid grid-cols-[52px_128px_122px_minmax(0,1fr)_52px_84px] items-center";

function Row({ trade }: { trade: ListedTrade }) {
	return (
		<div className={`${COLUMNS} h-[35px]`}>
			<span className="text-muted-foreground">{trade.time}</span>
			<span>
				{trade.symbol}{" "}
				<span className="text-muted-foreground">
					{TRADE_SIDE_LABEL[trade.side]}
				</span>
			</span>
			<span className="text-muted-foreground">{trade.strategy}</span>
			<span className="truncate pr-3">
				{trade.mistake && (
					<span className="text-muted-foreground">{trade.mistake}. </span>
				)}
				<span className="text-pen">{trade.note}</span>
			</span>
			<span className="text-right text-muted-foreground">{rText(trade.r)}</span>
			<Result value={trade.netPnl} className="text-right" />
		</div>
	);
}

/** The Trades page of the app, with the trades of the sample. */
export function MockTrades() {
	const days = [...groupBy(LAST_TRADES, ({ day }) => day)];
	const shown = tradesIn(SHOWN_DAYS);
	return (
		<Picture
			label="The Trades page of JotTrade. Each day lists its trades with the result and, in blue, the note of the trader."
			className="flex h-[590px] w-[1010px] overflow-hidden rounded-xl bg-background text-sm shadow-2xl shadow-black/25 ring-1 ring-edge"
		>
			<MockSidebar active="Trades" balance={DEPOSIT + sumOf(SAMPLE_TRADES)} />
			<div className="min-w-0 flex-1 px-6">
				<div className="flex h-12 items-center justify-between">
					<p className="text-2xl font-medium">Trades</p>
					<Button tabIndex={-1}>Log trade</Button>
				</div>
				<div className="flex h-16 items-start gap-6">
					<p className="w-32 shrink-0 pt-2">
						{rangeLabel(SHOWN_DAYS, SAMPLE_TODAY)}
						<span className="block text-xs text-muted-foreground">
							{plural(shown.length, "trade")}
						</span>
					</p>
					<div className="relative h-14 flex-1">
						<div className="absolute inset-x-0 top-0 bottom-3.5">
							<StripBars results={SAMPLE_RESULTS} days={SAMPLE_DAYS} />
							<Selection range={SHOWN_DAYS} days={SAMPLE_DAYS} />
						</div>
						<MonthLabels days={SAMPLE_DAYS} />
					</div>
				</div>
				<div className="mt-2 overflow-hidden rounded-t-lg border border-b-0 bg-card">
					<div
						className={`${COLUMNS} h-[30px] bg-secondary px-4 text-xs text-faint`}
					>
						<span>Time</span>
						<span>Symbol</span>
						<span>Strategy</span>
						<span>Your note</span>
						<span className="text-right">R</span>
						<span className="text-right">Result</span>
					</div>
					{days.map(([day, trades]) => (
						<div key={day} className="border-b px-4 pb-1">
							<p className="flex h-10 items-center justify-between font-medium">
								{dayName(day)}
								<span>{signed(sumOf(trades))}</span>
							</p>
							{trades.map((trade) => (
								<Row key={trade.time} trade={trade} />
							))}
						</div>
					))}
				</div>
			</div>
		</Picture>
	);
}
