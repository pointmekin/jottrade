import { Maximize2, Minus, Plus } from "lucide-react";
import {
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { Button } from "@/components/ui/button";
import { useOpenPosition } from "@/hooks/use-broker";
import { useDayClock } from "@/hooks/use-day-clock";
import { candleStory } from "@/lib/candle-story";
import { type Trade, TradeStatus } from "@/lib/trade";
import { candleSourceText, type TradeCandles } from "@/lib/trade-candles";
import { CandlePrices, CandleSlider } from "./candle-reader";
import {
	drawTradingView,
	type TradingViewDrawing,
} from "./tradingview-drawing";

const ZOOM_STEP = 0.7;

type Range = ReturnType<TradingViewDrawing["visible"]>;

function onThemeChange(notify: () => void) {
	const observer = new MutationObserver(notify);
	observer.observe(document.documentElement, { attributeFilter: ["class"] });
	return () => observer.disconnect();
}
const themeClass = () => document.documentElement.className;

/** The trade on TradingView Lightweight Charts, as tall as the JotTrade chart. */
export function TradingViewChart({
	trade,
	chart,
}: {
	trade: Trade & { portfolioId: number };
	chart: TradeCandles;
}) {
	const { timeZone } = useDayClock(trade.portfolioId);
	const theme = useSyncExternalStore(onThemeChange, themeClass);
	const isOpen = trade.status === TradeStatus.Open;
	const { data: now } = useOpenPosition(trade.portfolioId, trade.id, isOpen);
	const story = useMemo(
		() => candleStory(trade, chart, isOpen ? now : null),
		[trade, chart, isOpen, now],
	);
	const place = useRef<HTMLDivElement>(null);
	const drawing = useRef<TradingViewDrawing>(null);
	const isMoved = useRef(false);
	/** What the trader zoomed to. New data draws the chart again, and must not move it. */
	const seen = useRef<{ candles: number; range: Range } | null>(null);
	const [chosen, setChosen] = useState<number | null>(null);
	const { candles } = chart;
	const index = chosen === null ? null : Math.min(chosen, candles.length - 1);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the theme changes the colours that the canvas reads.
	useEffect(() => {
		if (!place.current) return;
		const drawn = drawTradingView(place.current, {
			trade,
			chart,
			story,
			timeZone,
			onChoose: setChosen,
		});
		drawing.current = drawn;
		const count = chart.candles.length;
		let kept =
			isMoved.current && seen.current?.candles === count
				? seen.current.range
				: null;
		if (!kept) isMoved.current = false;
		const resize = new ResizeObserver(() => {
			if (kept) drawn.show(kept);
			else if (!isMoved.current) drawn.showAll();
			kept = null;
		});
		resize.observe(place.current);
		return () => {
			resize.disconnect();
			seen.current = { candles: count, range: kept ?? drawn.visible() };
			drawn.remove();
			drawing.current = null;
		};
	}, [trade, chart, story, timeZone, theme]);

	const zoom = (factor: number) => {
		isMoved.current = true;
		drawing.current?.zoom(factor);
	};
	const showAll = () => {
		isMoved.current = false;
		drawing.current?.showAll();
	};
	const controls = [
		["Zoom out", Minus, () => zoom(1 / ZOOM_STEP)],
		["Zoom in", Plus, () => zoom(ZOOM_STEP)],
		["Show all", Maximize2, showAll],
	] as const;
	return (
		<section
			aria-label={`Price chart of ${trade.symbol}. ${candleSourceText(chart)}`}
			className="flex h-[276px] flex-col"
		>
			<div className="flex h-7 items-center justify-between gap-2 pointer-coarse:h-9">
				<div className="min-w-0">
					{index !== null && (
						<CandlePrices
							candle={candles[index]}
							symbol={trade.symbol}
							timeZone={timeZone}
						/>
					)}
				</div>
				<div className="flex shrink-0 text-muted-foreground">
					{controls.map(([name, Icon, onClick]) => (
						<Button
							key={name}
							variant="ghost"
							size="icon-sm"
							aria-label={name}
							title={name}
							onClick={onClick}
						>
							<Icon className="size-3.5" />
						</Button>
					))}
				</div>
			</div>
			<div className="relative min-h-0 flex-1">
				<div
					ref={place}
					className="absolute inset-0"
					onPointerDown={() => {
						isMoved.current = true;
					}}
				/>
				<CandleSlider
					candles={candles}
					symbol={trade.symbol}
					timeZone={timeZone}
					chosen={index}
					onChoose={(next) => {
						setChosen(next);
						drawing.current?.point(next);
					}}
					className="pointer-events-none"
				/>
			</div>
		</section>
	);
}
