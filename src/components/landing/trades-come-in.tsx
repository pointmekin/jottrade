import type { CSSProperties } from "react";
import { usePlayInView } from "@/hooks/use-play-in-view";
import { sumOf } from "@/lib/landing-sample";
import { TRADE_SIDE_LABEL, TradeSide } from "@/lib/trade";
import { rText } from "@/lib/trade-story";
import { cn } from "@/lib/utils";
import { Result } from "./mock-parts";
import { BigTitle, Lead, WIDTH } from "./scene";
import { during, signed } from "./values";

/** One day of trades. `turn` is the angle at which each one falls. */
const SLIPS = [
	{
		time: "08:12",
		symbol: "EURUSD",
		side: TradeSide.Long,
		r: 1.1,
		netPnl: 132.4,
		source: "Exness sync",
		note: "Waited for the retest. It came.",
		turn: "-5deg",
	},
	{
		time: "09:47",
		symbol: "BTCUSDT",
		side: TradeSide.Short,
		r: -1,
		netPnl: -118.05,
		source: "Binance sync",
		note: "Bored. There was no setup here.",
		turn: "4deg",
	},
	{
		time: "13:30",
		symbol: "XAUUSD",
		side: TradeSide.Long,
		r: 2.2,
		netPnl: 264.6,
		source: "Exness statement, PDF",
		note: "Sat on my hands until the news was out.",
		turn: "-3deg",
	},
	{
		time: "15:05",
		symbol: "USTEC",
		side: TradeSide.Short,
		r: 0.6,
		netPnl: 71.9,
		source: "Trade history, CSV",
		note: "Out too early. The plan said 2R.",
		turn: "6deg",
	},
	{
		time: "20:18",
		symbol: "AAPL",
		side: TradeSide.Long,
		r: -0.4,
		netPnl: -46.2,
		source: "Logged by hand",
		note: "Small size, on purpose. First try of this idea.",
		turn: "-6deg",
	},
];

type Slip = (typeof SLIPS)[number];

/** The slips drop from the lowest row up, so none falls over another. Then the pen adds the notes from the top. */
const dropping = (index: number, turn: string) => {
	const from = 0.02 + (SLIPS.length - 1 - index) * 0.05;
	return during(from, from + 0.2, { "--turn": turn } as CSSProperties);
};
const landed = during(0.42, 0.5);
const writing = (index: number) =>
	during(0.5 + index * 0.08, 0.62 + index * 0.08);

function SlipRow({ slip, index }: { slip: Slip; index: number }) {
	return (
		<li
			className="scene-part scene-drop relative"
			style={dropping(index, slip.turn)}
		>
			<div
				aria-hidden
				className="scene-part scene-hide absolute inset-0 rounded-md bg-field ring-1 ring-edge"
				style={landed}
			/>
			<div className="relative grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5 text-base sm:h-[60px] sm:grid-cols-[3rem_9.5rem_minmax(0,1fr)_3rem_6rem] sm:py-0 md:px-5">
				<span className="text-sm text-faint">{slip.time}</span>
				<span>
					{slip.symbol}{" "}
					<span className="text-muted-foreground">
						{TRADE_SIDE_LABEL[slip.side]}
					</span>
					<span className="block text-xs text-muted-foreground">
						{slip.source}
					</span>
				</span>
				<span className="max-sm:order-last max-sm:col-span-2 max-sm:col-start-2">
					<span
						className="scene-part scene-write block text-pen"
						style={writing(index)}
					>
						{slip.note}
					</span>
				</span>
				<span className="text-right text-muted-foreground max-sm:hidden">
					{rText(slip.r)}
				</span>
				<Result value={slip.netPnl} className="text-right" />
			</div>
		</li>
	);
}

/** The trades of one day drop in the list, and then the notes are written. */
export function TradesComeIn() {
	const scene = usePlayInView<HTMLDivElement>();
	return (
		<section className="py-24 lg:py-36">
			<div
				className={cn(
					WIDTH,
					"grid items-center gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]",
				)}
			>
				<div>
					<BigTitle
						className="text-[clamp(2.5rem,5.2vw,4.75rem)] leading-[0.98]"
						first="Import trades from Exness and Binance."
					/>
					<Lead className="mt-6">
						Connect Exness or Binance USDⓈ-M Futures with a read-only key, and
						new trades import every day. You can also upload an Exness
						statement, or log a trade by hand. Then add a note about why you
						took it.
					</Lead>
				</div>
				<div
					ref={scene}
					className="scene rounded-xl bg-card py-3 [--drop:3rem] lg:[--drop:9rem]"
					style={{ "--time": "3000ms" } as CSSProperties}
				>
					<p className="flex justify-between px-3 py-2 text-base font-medium md:px-5">
						Fri Dec 18
						<span className="scene-part scene-show" style={landed}>
							{signed(sumOf(SLIPS))}
						</span>
					</p>
					<ol>
						{SLIPS.map((slip, index) => (
							<SlipRow key={slip.time} slip={slip} index={index} />
						))}
					</ol>
				</div>
			</div>
		</section>
	);
}
