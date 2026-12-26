import { type KeyboardEvent, type PointerEvent, useState } from "react";
import { useOpenPosition } from "@/hooks/use-broker";
import { useDayClock } from "@/hooks/use-day-clock";
import { type CandleFacts, candleRows } from "@/lib/candle-facts";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { ExecutionKind } from "@/lib/position";
import {
	CHART_HEIGHT,
	ChartSize,
	type Moment,
	priceScale,
} from "@/lib/price-chart";
import { type Trade, TradeStatus } from "@/lib/trade";
import {
	type Candle,
	candleSourceText,
	type TradeCandles,
} from "@/lib/trade-candles";
import { PriceLevelKind, priceLevels } from "@/lib/trade-story";
import { axisTimeText, isSameDate } from "@/lib/trade-time";
import { PriceFrame } from "./price-frame";

type OwnedTrade = Trade & { portfolioId: number };

const BODY_SHARE = 0.68;
const KEY_STEP: Record<string, number> = {
	ArrowLeft: -1,
	ArrowDown: -1,
	ArrowRight: 1,
	ArrowUp: 1,
	PageDown: -10,
	PageUp: 10,
};

/** One dot for each kind of fill in a candle. More would lie on top of each other. */
function momentsOf({ fills, size }: TradeCandles): Moment[] {
	const moments = new Map<string, Moment>();
	for (const fill of fills) {
		const at = new Date(fill.at);
		const key = `${fill.kind}:${Math.floor(at.getTime() / size)}`;
		if (!moments.has(key))
			moments.set(key, {
				kind:
					fill.kind === ExecutionKind.Entry
						? PriceLevelKind.Entry
						: PriceLevelKind.Exit,
				at,
				price: Number(fill.price),
			});
	}
	return [...moments.values()];
}

type Scale = {
	xOf: (at: number) => number;
	yOf: (price: number) => number;
};

/** Green up, red down. A gap in the prices stays empty, because each candle sits at its own time. */
function Candles({ chart, xOf, yOf }: Scale & { chart: TradeCandles }) {
	const width = xOf(chart.from + chart.size) - xOf(chart.from);
	return (
		<svg aria-hidden="true" className="absolute inset-0 size-full">
			{chart.candles.map(([start, open, high, low, close]) => {
				const left = xOf(start);
				const middle = `${left + width / 2}%`;
				const top = yOf(Math.max(open, close));
				return (
					<g
						key={start}
						className={
							close >= open
								? "fill-candle-up stroke-candle-up"
								: "fill-candle-down stroke-candle-down"
						}
					>
						<line
							x1={middle}
							x2={middle}
							y1={yOf(high)}
							y2={yOf(low)}
							strokeWidth={1}
						/>
						<rect
							stroke="none"
							x={`${left + (width * (1 - BODY_SHARE)) / 2}%`}
							width={`${width * BODY_SHARE}%`}
							y={top}
							height={Math.max(1, yOf(Math.min(open, close)) - top)}
						/>
					</g>
				);
			})}
		</svg>
	);
}

function candleText(
	[start, ...prices]: Candle,
	symbol: string,
	timeZone: string,
) {
	const [open, high, low, close] = prices.map(
		// The axis already says which currency the prices are in.
		(price) => formatInstrumentPrice(price, symbol).split(" ")[0],
	);
	return {
		time: axisTimeText(new Date(start), false, timeZone),
		prices: [
			["Open", open],
			["High", high],
			["Low", low],
			["Close", close],
		],
	};
}

/** Pointing, dragging and the arrow keys all choose one candle, and its prices show above the chart. */
function CandleReader({
	chart,
	symbol,
	timeZone,
	xOf,
}: Pick<Scale, "xOf"> & {
	chart: TradeCandles;
	symbol: string;
	timeZone: string;
}) {
	const { candles, size } = chart;
	const [chosen, setChosen] = useState<number | null>(null);
	const last = candles.length - 1;
	const index = Math.min(chosen ?? last, last);
	const text = candleText(candles[index], symbol, timeZone);

	const choose = (event: PointerEvent<HTMLElement>) => {
		const { left, width } = event.currentTarget.getBoundingClientRect();
		const at = ((event.clientX - left) / width) * 100;
		const distance = ([start]: Candle) => Math.abs(xOf(start + size / 2) - at);
		setChosen(
			candles.reduce(
				(best, candle, one) =>
					distance(candle) < distance(candles[best]) ? one : best,
				0,
			),
		);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const step = KEY_STEP[event.key];
		let next = step === undefined ? undefined : index + step;
		if (event.key === "Home") next = 0;
		if (event.key === "End") next = last;
		if (next === undefined) return;
		event.preventDefault();
		setChosen(Math.min(Math.max(next, 0), last));
	};
	return (
		<>
			{chosen !== null && (
				<>
					<div
						aria-hidden="true"
						className="absolute top-5 bottom-0 border-l border-edge"
						style={{ left: `${xOf(candles[index][0] + size / 2)}%` }}
					/>
					<div
						aria-hidden="true"
						className="pointer-events-none absolute top-0 -right-[100px] left-0 z-10 flex flex-wrap gap-x-2 text-xs whitespace-nowrap text-muted-foreground max-sm:gap-x-1.5 max-sm:text-[11px]"
					>
						<span className="text-foreground">{text.time}</span>
						{text.prices.map(([name, price]) => (
							<span key={name}>
								<span className="text-faint">{name[0]}</span> {price}
							</span>
						))}
					</div>
				</>
			)}
			<div
				role="slider"
				tabIndex={0}
				aria-label="Candle"
				aria-valuemin={1}
				aria-valuemax={candles.length}
				aria-valuenow={index + 1}
				aria-valuetext={`${text.time}. ${text.prices.map((one) => one.join(" ")).join(", ")}`}
				className="absolute inset-0 touch-pan-y rounded-sm"
				onPointerDown={choose}
				onPointerMove={choose}
				onPointerLeave={(event) => {
					// A finger that lifts keeps its candle on the screen.
					if (event.pointerType === "mouse") setChosen(null);
				}}
				onFocus={() => setChosen((known) => known ?? last)}
				onBlur={() => setChosen(null)}
				onKeyDown={onKeyDown}
			/>
		</>
	);
}

/** A label closer to the other one than this, in percent of the width, joins it. */
const JOIN = { oneDay: 28, moreDays: 52 };
const HALF_LABEL = { oneDay: 18, moreDays: 40 };

/** The times of the entry and the exit are always there. Close to each other, they share one label. */
function TradeTimes({
	start,
	end,
	timeZone,
	xOf,
}: Pick<Scale, "xOf"> & {
	start: number;
	end: number | null;
	timeZone: string;
}) {
	const isOneDay = isSameDate(
		new Date(start),
		new Date(end ?? start),
		timeZone,
	);
	const room = isOneDay ? "oneDay" : "moreDays";
	const text = (at: number) => axisTimeText(new Date(at), isOneDay, timeZone);
	const isJoined = end !== null && xOf(end) - xOf(start) < JOIN[room];
	const labels = isJoined
		? [
				{
					at: (xOf(start) + xOf(end)) / 2,
					text:
						text(start) === text(end)
							? text(start)
							: `${text(start)} to ${text(end)}`,
					half: HALF_LABEL[room] * 2 + 8,
				},
			]
		: [start, end].flatMap((at) =>
				at === null
					? []
					: [{ at: xOf(at), text: text(at), half: HALF_LABEL[room] }],
			);
	return (
		<div className="relative mr-[100px] h-5 text-xs text-faint">
			{labels.map((label) => (
				<span
					key={label.text}
					className="absolute -translate-x-1/2 whitespace-nowrap"
					style={{
						left: `clamp(${label.half}px, ${label.at}%, calc(100% - ${label.half}px))`,
					}}
				>
					{label.text}
				</span>
			))}
		</div>
	);
}

/** The trade on the price, from before the entry to after the exit. */
export function CandleChart({
	trade,
	chart,
	facts,
	size,
	height,
}: {
	trade: OwnedTrade;
	chart: TradeCandles;
	facts: CandleFacts;
	size: ChartSize;
	height?: number;
}) {
	const { timeZone } = useDayClock(trade.portfolioId);
	const isFull = size === ChartSize.Full;
	const isOpen = trade.status === TradeStatus.Open;
	const position = useOpenPosition(
		trade.portfolioId,
		trade.id,
		isOpen && isFull,
	);
	const now = isOpen && isFull ? position.data : null;
	const levels = priceLevels(trade, now?.price);
	const moments = momentsOf(chart);
	if (now?.price && now.readAt)
		moments.push({
			kind: PriceLevelKind.Now,
			at: new Date(now.readAt),
			price: Number(now.price),
		});

	const yOf = priceScale(
		[
			...levels.map((level) => level.price),
			...moments.map((moment) => moment.price),
			...chart.candles.flatMap(([, , high, low]) => [high, low]),
		],
		size,
		height,
	);
	const lastMoment = Math.max(...moments.map((moment) => moment.at.getTime()));
	const end = Math.max(chart.to, lastMoment);
	const xOf = (at: number) => ((at - chart.from) / (end - chart.from)) * 100;
	const timesOf = (kind: ExecutionKind) =>
		chart.fills.flatMap((fill) =>
			fill.kind === kind ? [Date.parse(fill.at)] : [],
		);
	const entryAt = Math.min(...timesOf(ExecutionKind.Entry));
	const exitAt = isOpen ? null : Math.max(...timesOf(ExecutionKind.Exit));

	const frame = (
		<PriceFrame
			trade={trade}
			size={size}
			height={height}
			levels={levels}
			moments={moments}
			yOf={yOf}
			xOf={(at) => xOf(at.getTime())}
			open={{ from: xOf(entryAt), to: exitAt === null ? 100 : xOf(exitAt) }}
		>
			<Candles chart={chart} xOf={xOf} yOf={yOf} />
		</PriceFrame>
	);
	if (!isFull)
		return (
			<div
				role="img"
				aria-label={candleRows(trade, chart, facts, timeZone)
					.map(({ label, value }) => `${label}: ${value}`)
					.join(". ")}
			>
				{frame}
			</div>
		);
	return (
		<section
			aria-label={`Price chart of ${trade.symbol}. ${candleSourceText(chart)}`}
		>
			<div className="relative">
				{frame}
				<div
					className="absolute top-0 right-[100px] left-0"
					style={{ height: CHART_HEIGHT[size] }}
				>
					<CandleReader
						key={chart.from}
						chart={chart}
						symbol={trade.symbol}
						timeZone={timeZone}
						xOf={xOf}
					/>
				</div>
			</div>
			<TradeTimes start={entryAt} end={exitAt} timeZone={timeZone} xOf={xOf} />
		</section>
	);
}
