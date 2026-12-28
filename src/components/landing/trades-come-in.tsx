import type { CSSProperties } from "react";
import { ScrollPart, useScrollProgress } from "@/hooks/use-scroll-progress";
import { sumOf } from "@/lib/landing-sample";
import { TRADE_SIDE_LABEL, TradeSide } from "@/lib/trade";
import { rText } from "@/lib/trade-story";
import { cn } from "@/lib/utils";
import { Result } from "./mock-parts";
import { BigTitle, Lead, WIDTH } from "./scene";
import { during, signed } from "./values";

/** One day of slips. `x`, `y` and `turn` say from where each one falls. */
const SLIPS = [
	{
		time: "08:12",
		symbol: "EURUSD",
		side: TradeSide.Long,
		r: 1.1,
		netPnl: 132.4,
		source: "Exness sync",
		note: "Waited for the retest. It came.",
		place: { x: "-56vw", y: "-50vh", turn: "-13deg" },
	},
	{
		time: "09:47",
		symbol: "BTCUSDT",
		side: TradeSide.Short,
		r: -1,
		netPnl: -118.05,
		source: "Binance sync",
		note: "Bored. There was no setup here.",
		place: { x: "-6vw", y: "-62vh", turn: "19deg" },
	},
	{
		time: "13:30",
		symbol: "XAUUSD",
		side: TradeSide.Long,
		r: 2.2,
		netPnl: 264.6,
		source: "Exness statement, PDF",
		note: "Sat on my hands until the news was out.",
		place: { x: "-34vw", y: "-58vh", turn: "9deg" },
	},
	{
		time: "15:05",
		symbol: "USTEC",
		side: TradeSide.Short,
		r: 0.6,
		netPnl: 71.9,
		source: "Trade history, CSV",
		note: "Out too early. The plan said 2R.",
		place: { x: "12vw", y: "-66vh", turn: "-24deg" },
	},
	{
		time: "20:18",
		symbol: "AAPL",
		side: TradeSide.Long,
		r: -0.4,
		netPnl: -46.2,
		source: "Logged by hand",
		note: "Small size, on purpose. First try of this idea.",
		place: { x: "-19vw", y: "-68vh", turn: "-31deg" },
	},
];

type Slip = (typeof SLIPS)[number];

/** The slips land one after the other, then the pen adds the notes in the same order. */
const landing = (index: number, { x, y, turn }: Slip["place"]) =>
	during(0.04 + index * 0.05, 0.42 + index * 0.05, {
		"--x": x,
		"--y": y,
		"--turn": turn,
	} as CSSProperties);
const landed = (index: number) =>
	during(0.34 + index * 0.05, 0.43 + index * 0.05);
const writing = (index: number) =>
	during(0.67 + index * 0.05, 0.75 + index * 0.05);

function SlipRow({ slip, index }: { slip: Slip; index: number }) {
	return (
		<li
			className="scene-part scene-land relative"
			style={landing(index, slip.place)}
		>
			<div
				aria-hidden
				className="scene-part scene-hide absolute inset-0 rounded-md bg-field ring-1 ring-edge"
				style={landed(index)}
			/>
			<div className="relative grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3 px-3 py-2.5 text-base sm:h-[60px] sm:grid-cols-[3rem_9rem_minmax(0,1fr)_3rem_6rem] sm:py-0 md:px-5">
				<span className="text-sm text-faint">{slip.time}</span>
				<span>
					{slip.symbol}{" "}
					<span className="text-muted-foreground">
						{TRADE_SIDE_LABEL[slip.side]}
					</span>
				</span>
				<span className="relative max-sm:order-last max-sm:col-span-2 max-sm:col-start-2">
					<span
						aria-hidden
						className="scene-part scene-hide absolute inset-0 truncate text-sm/[1.3125rem] text-muted-foreground"
						style={landed(index)}
					>
						{slip.source}
					</span>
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

/** Loose slips from the brokers fall in one tidy day, and then the notes are written. */
export function TradesComeIn() {
	const scene = useScrollProgress<HTMLElement>(ScrollPart.Whole);
	return (
		<section
			ref={scene}
			className="scene scene-pinned relative z-20 max-lg:mt-10"
			style={{ "--long": "300vh" } as CSSProperties}
		>
			<div className="scene-stage flex flex-col justify-center py-20">
				<div
					className={cn(
						WIDTH,
						"grid items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]",
					)}
				>
					{/* On a narrow window the slips fall behind the words, not through them. */}
					<div className="relative z-10 max-lg:-mx-5 max-lg:bg-background max-lg:px-5 max-lg:pb-2">
						<BigTitle
							className="text-[clamp(2.5rem,5.2vw,4.75rem)] leading-[0.98]"
							first="Your trades come in on their own."
						/>
						<Lead className="mt-6">
							Connect Exness or Binance USDⓈ-M Futures with a read-only key and
							they sync each day. Or drop an Exness statement, or log a trade by
							hand in a few seconds.
						</Lead>
						<p
							className="scene-part scene-write mt-8 pb-[0.15em] text-[clamp(2.25rem,4.2vw,4rem)] leading-[0.98] font-medium tracking-[-0.045em] text-pen"
							style={during(0.64, 0.76)}
						>
							You add the why.
						</p>
					</div>
					<div className="rounded-xl bg-card py-3">
						<p className="flex justify-between px-3 py-2 text-base font-medium md:px-5">
							Fri Dec 18
							<span
								className="scene-part scene-show"
								style={during(0.62, 0.68)}
							>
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
			</div>
		</section>
	);
}
