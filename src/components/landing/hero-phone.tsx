import { Plus, Search } from "lucide-react";
import { ResultStrip } from "@/components/catch-up/result-strip";
import { LimitMeter } from "@/components/home/limit-meter";
import { TraderNote } from "@/components/trader-note";
import { formatMoney } from "@/lib/currency";
import { LAST_TRADES, SAMPLE_TODAY, sumOf } from "@/lib/landing-sample";
import { TRADE_SIDE_LABEL } from "@/lib/trade";
import { Phone, PhoneTabs, Picture, Result } from "./mock-parts";

export const DAILY_LIMIT = 300;
const TODAY = sumOf(LAST_TRADES.filter(({ day }) => day === SAMPLE_TODAY));
/** A day in profit does not raise the limit. */
const LOSS_TODAY = Math.max(0, -TODAY);
const WAITING = LAST_TRADES.map(({ netPnl }, id) => ({ id, result: netPnl }));

/** Home on a phone: today, the room that is left, and the last trades with their notes. */
export function HeroPhone() {
	return (
		<Picture label="Home of JotTrade on a phone: the result of today, and what is left before the daily limit.">
			<Phone>
				<div className="flex-1 space-y-4 px-4 text-sm">
					<div className="flex items-start justify-between">
						<p className="text-2xl font-medium">
							Home
							<span className="block text-sm font-normal text-muted-foreground">
								Main account
							</span>
						</p>
						<span className="flex items-center gap-3 pt-1">
							<Search strokeWidth={1.5} className="size-4" />
							<span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground">
								<Plus strokeWidth={1.5} className="size-4" />
							</span>
						</span>
					</div>
					<div>
						<p className="text-muted-foreground">Today</p>
						<Result
							value={TODAY}
							className="block text-[2rem] leading-10 font-medium tracking-[-0.02em]"
						/>
						<div className="mt-3">
							<LimitMeter
								name="Daily loss limit"
								left={`${formatMoney(DAILY_LIMIT - LOSS_TODAY)} left`}
								used={LOSS_TODAY / DAILY_LIMIT}
							/>
						</div>
					</div>
					<div className="flex items-center gap-3 rounded-lg bg-field p-3">
						<ResultStrip hasColour bars={WAITING} />
						<span>
							<span className="block font-medium">
								Review {WAITING.length} trades
							</span>
							<span className="text-xs text-muted-foreground">
								One at a time. Stop when you want.
							</span>
						</span>
					</div>
					<div className="space-y-3">
						<p className="text-xl font-medium">Latest trades</p>
						{LAST_TRADES.slice(1, 5).map((trade) => (
							<div key={trade.day + trade.time}>
								<p className="flex justify-between">
									<span>
										{trade.symbol}{" "}
										<span className="text-muted-foreground">
											{TRADE_SIDE_LABEL[trade.side]}
										</span>
									</span>
									<Result value={trade.netPnl} />
								</p>
								{trade.note && (
									<TraderNote className="mt-1 w-fit px-2.5 py-1 text-xs">
										{trade.note}
									</TraderNote>
								)}
							</div>
						))}
					</div>
				</div>
				<PhoneTabs active="Home" />
			</Phone>
		</Picture>
	);
}
