/*
 * TradingView Lightweight Charts™
 * Copyright (с) 2025 TradingView, Inc. https://www.tradingview.com/
 */
import {
	CandlestickSeries,
	ColorType,
	CrosshairMode,
	createChart,
	type IChartApi,
	type IPrimitivePaneRenderer,
	type ISeriesApi,
	type ISeriesPrimitive,
	LineStyle,
	type Logical,
	type Time,
	type UTCTimestamp,
} from "lightweight-charts";
import { type CandleStory, placeOf } from "@/lib/candle-story";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { levelName } from "@/lib/price-chart";
import type { Trade } from "@/lib/trade";
import { CandleSize, type TradeCandles } from "@/lib/trade-candles";
import { knownPrices, PriceLevelKind, planDistances } from "@/lib/trade-story";
import { axisTimeText } from "@/lib/trade-time";

/** Room for the name of a level, right of the last candle. */
const NAME_ROOM = 84;
const DOT_RADIUS = 5;
const MIN_VISIBLE_CANDLES = 5;

/** A canvas cannot read the colour tokens, so they go in as values. */
function readColors(element: HTMLElement) {
	const style = getComputedStyle(element);
	const color = (token: string) => style.getPropertyValue(token).trim();
	return {
		surface: color("--card"),
		text: color("--muted-foreground"),
		strong: color("--foreground"),
		line: color("--input"),
		grid: color("--border"),
		up: color("--candle-up"),
		down: color("--candle-down"),
		risk: color("--destructive-wash"),
		reward: color("--success-wash"),
		label: color("--pressed"),
		font: style.fontFamily,
	};
}
type Colors = ReturnType<typeof readColors>;

const timeOf = (milliseconds: number) => (milliseconds / 1000) as UTCTimestamp;
const dateOf = (time: Time) => new Date((time as UTCTimestamp) * 1000);

export type Drawing = {
	trade: Trade;
	chart: TradeCandles;
	story: CandleStory;
	timeZone: string;
	onChoose: (index: number | null) => void;
};

type Range = { from: number; to: number };
type Place = {
	xOf: (at: number) => number;
	yOf: (price: number) => number;
};

/** The digits of the instrument, the same for each price on the axis. */
function decimalsOf({ trade, chart, story }: Drawing) {
	const prices = [
		...story.levels.map(({ price }) => price),
		...chart.candles.flatMap(([, ...one]) => one),
	];
	return Math.max(
		...prices.map(
			(price) =>
				formatInstrumentPrice(price, trade.symbol).split(" ")[0].split(".")[1]
					?.length ?? 0,
		),
	);
}

function drawPlan(
	context: CanvasRenderingContext2D,
	{ trade, story }: Drawing,
	{ xOf, yOf }: Place,
	colors: Colors,
) {
	const { entry, stop, target } = knownPrices(trade);
	const { toStop, toTarget } = planDistances(trade);
	if (!entry) return;
	const left = xOf(story.entryAt);
	const width = xOf(story.exitAt ?? Number.POSITIVE_INFINITY) - left;
	const area = (price: number, color: string) => {
		context.fillStyle = color;
		context.fillRect(
			left,
			yOf(entry.price),
			width,
			yOf(price) - yOf(entry.price),
		);
	};
	if (stop && toStop) area(stop.price, colors.risk);
	if (target && toTarget) area(target.price, colors.reward);
}

function drawFills(
	context: CanvasRenderingContext2D,
	{ story }: Drawing,
	{ xOf, yOf }: Place,
	colors: Colors,
) {
	for (const { kind, at, price } of story.moments) {
		const isEntry = kind === PriceLevelKind.Entry;
		context.beginPath();
		context.arc(xOf(at.getTime()), yOf(price), DOT_RADIUS, 0, 2 * Math.PI);
		context.fillStyle = isEntry ? colors.surface : colors.strong;
		context.fill();
		context.lineWidth = 2;
		context.strokeStyle = isEntry ? colors.strong : colors.surface;
		context.stroke();
	}
}

/** Draws the plan behind the candles and the fills on them, each at its exact time. */
function positionPrimitive(
	drawing: Drawing,
	api: IChartApi,
	series: ISeriesApi<"Candlestick">,
	colors: Colors,
): ISeriesPrimitive<Time> {
	const { candles, size } = drawing.chart;
	const scale = api.timeScale();
	const renderer = (draw: typeof drawPlan): IPrimitivePaneRenderer => ({
		draw: (target) =>
			target.useMediaCoordinateSpace(({ context }) => {
				const first = scale.logicalToCoordinate(0 as Logical);
				if (first === null) return;
				const spacing = scale.options().barSpacing;
				draw(
					context,
					drawing,
					{
						xOf: (at) => first + placeOf(candles, size, at) * spacing,
						yOf: (price) => series.priceToCoordinate(price) ?? 0,
					},
					colors,
				);
			}),
	});
	const views = [
		{ zOrder: () => "bottom" as const, renderer: () => renderer(drawPlan) },
		{ zOrder: () => "top" as const, renderer: () => renderer(drawFills) },
	];
	return { paneViews: () => views };
}

function createBase(
	container: HTMLElement,
	{ chart, timeZone }: Drawing,
	colors: Colors,
) {
	const isIntraday = chart.size < CandleSize.OneDay;
	const isDate = (type: number) => type < 3;
	return createChart(container, {
		autoSize: true,
		layout: {
			background: { type: ColorType.Solid, color: colors.surface },
			textColor: colors.text,
			fontFamily: colors.font,
			fontSize: 11,
			// The licence asks for a visible link to TradingView.
			attributionLogo: true,
		},
		grid: {
			vertLines: { visible: false },
			horzLines: { color: colors.grid },
		},
		crosshair: {
			mode: CrosshairMode.Normal,
			vertLine: { color: colors.line, labelBackgroundColor: colors.label },
			horzLine: { color: colors.line, labelBackgroundColor: colors.label },
		},
		rightPriceScale: { borderVisible: false },
		timeScale: {
			borderVisible: false,
			timeVisible: isIntraday,
			// The library knows only UTC, so each label gets the clock of the account.
			tickMarkFormatter: (time: Time, type: number) => {
				const [day, clock] = axisTimeText(dateOf(time), false, timeZone).split(
					", ",
				);
				return isIntraday && !isDate(type) ? clock : day;
			},
		},
		localization: {
			timeFormatter: (time: Time) =>
				axisTimeText(dateOf(time), false, timeZone),
		},
		// The wheel and a finger that moves up or down scroll the page.
		handleScroll: { mouseWheel: false, vertTouchDrag: false },
		handleScale: { mouseWheel: false },
	});
}

function addCandles(api: IChartApi, drawing: Drawing, colors: Colors) {
	const { chart, story } = drawing;
	const decimals = decimalsOf(drawing);
	const known = [...story.levels, ...story.moments].map(({ price }) => price);
	const series = api.addSeries(CandlestickSeries, {
		upColor: colors.up,
		wickUpColor: colors.up,
		downColor: colors.down,
		wickDownColor: colors.down,
		borderVisible: false,
		priceLineVisible: false,
		lastValueVisible: false,
		priceFormat: {
			type: "custom",
			minMove: 10 ** -decimals,
			formatter: (price: number) =>
				price.toLocaleString("en-US", {
					minimumFractionDigits: decimals,
					maximumFractionDigits: decimals,
				}),
		},
		// The stop and the target stay in view, also when no candle reached them.
		autoscaleInfoProvider: (
			original: () => {
				priceRange: { minValue: number; maxValue: number } | null;
			} | null,
		) => {
			const range = original()?.priceRange;
			const prices = range ? [...known, range.minValue, range.maxValue] : known;
			return {
				priceRange: {
					minValue: Math.min(...prices),
					maxValue: Math.max(...prices),
				},
			};
		},
	});
	series.setData(
		chart.candles.map(([start, open, high, low, close]) => ({
			time: timeOf(start),
			open,
			high,
			low,
			close,
		})),
	);
	for (const level of story.levels)
		series.createPriceLine({
			price: level.price,
			title: levelName(level, story.moments),
			color: colors.line,
			lineWidth: 1,
			lineStyle: LineStyle.Dashed,
			axisLabelColor: colors.label,
			axisLabelTextColor: colors.strong,
		});
	return series;
}

/** Draws one trade with TradingView Lightweight Charts. */
export function drawTradingView(container: HTMLElement, drawing: Drawing) {
	const { candles } = drawing.chart;
	const last = candles.length - 1;
	const colors = readColors(container);
	const api = createBase(container, drawing, colors);
	const series = addCandles(api, drawing, colors);
	series.attachPrimitive(positionPrimitive(drawing, api, series, colors));
	const scale = api.timeScale();
	let frame = 0;
	// The library applies a new range in the next frame, and gives the old one until then.
	let wanted: Range | null = null;
	scale.subscribeVisibleLogicalRangeChange(() => {
		wanted = null;
	});
	const show = (range: Range) => {
		wanted = range;
		scale.setVisibleLogicalRange(range);
	};

	const showAll = () => {
		const width = Math.max(scale.width(), 2 * NAME_ROOM);
		const room = (candles.length * NAME_ROOM) / (width - NAME_ROOM);
		show({ from: -0.5, to: last + 0.5 + room });
	};
	const visible = (): Range =>
		wanted ?? scale.getVisibleLogicalRange() ?? { from: 0, to: last };
	// Moving the candles also sends this event, with the candle that came under the old place.
	let hasKeyChoice = false;
	api.subscribeCrosshairMove(({ time, logical, sourceEvent }) => {
		if (hasKeyChoice && !sourceEvent) return;
		hasKeyChoice = false;
		drawing.onChoose(
			time === undefined || logical === undefined ? null : logical,
		);
	});

	return {
		showAll,
		visible,
		show,
		zoom: (factor: number) => {
			const { from, to } = visible();
			const middle = (from + to) / 2;
			const half = Math.max(MIN_VISIBLE_CANDLES, (to - from) * factor) / 2;
			show({ from: middle - half, to: middle + half });
		},
		point: (index: number | null) => {
			cancelAnimationFrame(frame);
			hasKeyChoice = index !== null;
			if (index === null) return api.clearCrosshairPosition();
			const { from, to } = visible();
			let shift = 0;
			if (index < from) shift = index - 0.5 - from;
			if (index > to) shift = index + 0.5 - to;
			const [start, , , , close] = candles[index];
			const pointNow = () =>
				api.setCrosshairPosition(close, timeOf(start), series);
			if (!shift) return pointNow();
			show({ from: from + shift, to: to + shift });
			// The library moves the candles in the next frame, and points at their old place before it.
			frame = requestAnimationFrame(pointNow);
		},
		remove: () => {
			cancelAnimationFrame(frame);
			api.remove();
		},
	};
}
export type TradingViewDrawing = ReturnType<typeof drawTradingView>;
