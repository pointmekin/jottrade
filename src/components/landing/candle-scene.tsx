import type { CSSProperties } from "react";
import { TraderNote } from "@/components/trader-note";
import { usePlayInView } from "@/hooks/use-play-in-view";
import {
	BEST,
	CANDLES,
	ENTRY,
	EXIT,
	KEPT_PERCENT,
	PRICE_RANGE,
	STOP,
} from "@/lib/landing-candles";
import { cn } from "@/lib/utils";
import { BigTitle, Lead, WIDTH } from "./scene";
import { during } from "./values";

const STEP = 24;
const HEIGHT = 380;
const CHART_WIDTH = CANDLES.length * STEP;
/** The candles take this part of the scene, and the words come after them. */
const DRAWN = { from: 0.02, to: 0.8 };

const xOf = (at: number) => at * STEP + STEP / 2;
const yOf = (price: number) =>
	((PRICE_RANGE.high - price) / (PRICE_RANGE.high - PRICE_RANGE.low)) * HEIGHT;
const momentOf = (at: number) =>
	DRAWN.from + ((DRAWN.to - DRAWN.from) * at) / CANDLES.length;

function Candles() {
	return CANDLES.map(({ open, close, high, low }, at) => {
		const isUp = close >= open;
		return (
			<g
				key={xOf(at)}
				className={cn(
					"scene-part scene-show",
					isUp ? "fill-candle-up" : "fill-candle-down",
				)}
				style={during(momentOf(at), momentOf(at + 1))}
			>
				<rect
					x={xOf(at) - 0.75}
					y={yOf(high)}
					width={1.5}
					height={yOf(low) - yOf(high)}
				/>
				<rect
					x={xOf(at) - 7}
					y={yOf(Math.max(open, close))}
					width={14}
					height={Math.max(1.5, Math.abs(yOf(open) - yOf(close)))}
					rx={1}
				/>
			</g>
		);
	});
}

const LEVELS = [
	{ name: "Best", price: BEST.price, at: BEST.at },
	{ name: "Exit", price: EXIT.price, at: EXIT.at },
	{ name: "Entry", price: ENTRY.price, at: ENTRY.at },
	{ name: "Stop", price: STOP, at: ENTRY.at },
];

function Levels() {
	return LEVELS.map(({ name, price, at }) => (
		<g
			key={name}
			className="scene-part scene-show"
			style={during(momentOf(at), momentOf(at + 2))}
		>
			<line
				x1={xOf(at)}
				x2={CHART_WIDTH + 12}
				y1={yOf(price)}
				y2={yOf(price)}
				strokeDasharray="3 4"
				className="stroke-muted-foreground"
			/>
			<text
				x={CHART_WIDTH + 20}
				y={yOf(price) + 4}
				className="fill-muted-foreground text-[13px]"
			>
				<tspan className="fill-foreground font-medium">{name}</tspan>{" "}
				{price.toFixed(2)}
			</text>
			{(name === "Entry" || name === "Exit") && (
				<circle
					cx={xOf(at)}
					cy={yOf(price)}
					r={6}
					strokeWidth={2.5}
					className={cn(
						"stroke-foreground",
						name === "Entry" ? "fill-background" : "fill-foreground",
					)}
				/>
			)}
		</g>
	));
}

/** One trade, candle by candle, with its entry, its exit and the best price in between. */
export function CandleScene() {
	const scene = usePlayInView<HTMLDivElement>();
	return (
		<section className="py-24 lg:py-36">
			<div className={WIDTH}>
				<BigTitle first="See your entry" second="and exit on a chart." />
				<Lead className="mt-8 md:ml-(--poster-step)">
					Trades from Exness or Binance can show a price chart. It marks where
					you got in, where you got out, and the best price in between.
				</Lead>
			</div>
			<div
				ref={scene}
				style={{ "--time": "2800ms" } as CSSProperties}
				className="scene mx-auto mt-14 w-full max-w-[80rem] overflow-hidden px-4 md:px-8"
			>
				<svg
					viewBox={`0 0 ${CHART_WIDTH + 130} ${HEIGHT}`}
					role="img"
					aria-label={`A long trade in gold. Entry ${ENTRY.price.toFixed(2)}, best price ${BEST.price.toFixed(2)}, exit ${EXIT.price.toFixed(2)}.`}
					className="h-auto w-[175%] max-w-none max-md:[transform:translateX(calc(var(--p)*-43%))] md:w-full"
				>
					<Candles />
					<Levels />
				</svg>
				<div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
					<p
						className="scene-part scene-rise text-xl font-medium"
						style={during(0.84, 0.92)}
					>
						{`You kept ${KEPT_PERCENT}% of the best move while the trade was open.`}
					</p>
					<div className="scene-part scene-rise" style={during(0.9, 0.98)}>
						<TraderNote>
							Gave some back. I would rather that than guess the top.
						</TraderNote>
					</div>
				</div>
			</div>
		</section>
	);
}
