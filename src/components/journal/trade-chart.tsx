import { Link } from "@tanstack/react-router";
import { type ReactNode, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useChartView, useSaveChartView } from "@/hooks/use-chart-view";
import { useDayClock } from "@/hooks/use-day-clock";
import { canHaveCandles, useTradeCandles } from "@/hooks/use-trade-candles";
import { useTradeMistakes } from "@/hooks/use-trade-mistakes";
import { useWasSeen } from "@/hooks/use-was-seen";
import { BROKER_INFO } from "@/lib/broker";
import {
	type CandleFacts,
	candleFacts,
	candleRows,
	candleSentences,
} from "@/lib/candle-facts";
import { CHART_VIEW_NAME, ChartView } from "@/lib/chart-view";
import { CHART_HEIGHT, ChartSize } from "@/lib/price-chart";
import { EARLY_EXIT, type Trade, TradeStatus } from "@/lib/trade";
import {
	type CandleAnswer,
	CandleFix,
	CandleStatus,
	candleSourceText,
	type TradeCandles,
} from "@/lib/trade-candles";
import { axisTimeText } from "@/lib/trade-time";
import { cn } from "@/lib/utils";
import { CandleChart } from "./candle-chart";
import { LazyTradingViewChart } from "./lazy-tradingview-chart";
import { TradePriceLine } from "./trade-price-line";

type OwnedTrade = Trade & { portfolioId: number };

/** Kept free from the start, so nothing moves when the candles come. */
const CAPTION_ROOM: Record<ChartSize, string> = {
	[ChartSize.Full]: "min-h-24 sm:min-h-12",
	[ChartSize.Panel]: "min-h-20",
	[ChartSize.Small]: "min-h-8",
	[ChartSize.Card]: "",
};

/** Offered when the price went on to the target. Only the trader sets it, and can take it back. */
function EarlyExit({ trade }: { trade: Trade }) {
	const { isChosen, toggle, error, isOffline } = useTradeMistakes(trade);
	const isMarked = isChosen(EARLY_EXIT);
	const markedText = isOffline
		? "Not saved yet. You are offline."
		: "Marked as early exit.";
	return (
		<span className="inline-flex flex-wrap items-center gap-x-2">
			{isMarked && markedText}
			<Button
				variant="link"
				size="sm"
				className="px-0 text-sm"
				onClick={() => toggle(EARLY_EXIT)}
			>
				{isMarked ? "Undo" : "Mark as early exit"}
			</Button>
			{error && (
				<span role="alert" className="text-warning">
					The mistake was not saved. {error.message}
				</span>
			)}
		</span>
	);
}

function ChartInWords({
	trade,
	chart,
	facts,
	id,
}: {
	trade: OwnedTrade;
	chart: TradeCandles;
	facts: CandleFacts;
	id: string;
}) {
	const { timeZone } = useDayClock(trade.portfolioId);
	return (
		<dl
			id={id}
			className="mt-2 grid max-w-xl grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm"
		>
			{candleRows(trade, chart, facts, timeZone).map(({ label, value }) => (
				<div key={label} className="contents">
					<dt className="text-muted-foreground">{label}</dt>
					<dd>{value}</dd>
				</div>
			))}
		</dl>
	);
}

/** One choice for all trades. */
function ChartViewSwitch({ view }: { view: ChartView }) {
	const { mutate, error } = useSaveChartView();
	return (
		<>
			{error && (
				<span role="alert" className="text-warning">
					{"Your chart choice wasn't saved."} {error.message}
				</span>
			)}
			<SegmentedControl
				label="Chart"
				options={CHART_VIEW_NAME}
				value={view}
				onChange={mutate}
				className="h-6 w-44"
			/>
		</>
	);
}

function CandleCaption({
	trade,
	chart,
	facts,
	size,
	view,
}: {
	trade: OwnedTrade;
	chart: TradeCandles;
	facts: CandleFacts;
	size: ChartSize;
	view: ChartView;
}) {
	const { timeZone } = useDayClock(trade.portfolioId);
	const [isInWords, setIsInWords] = useState(false);
	const wordsId = useId();
	const sentences = candleSentences(trade, facts).join(" ");
	const until =
		trade.status === TradeStatus.Open
			? `, until ${axisTimeText(new Date(chart.readAt), false, timeZone)}`
			: "";
	const source = `${candleSourceText(chart)}${until}`;
	if (size === ChartSize.Small)
		return <p className="text-xs text-pretty text-faint">{source}</p>;
	return (
		<>
			{sentences && (
				<p className="text-sm text-muted-foreground">
					{sentences}{" "}
					{facts.targetWithinMs !== null && <EarlyExit trade={trade} />}
				</p>
			)}
			<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs text-muted-foreground">
				<span>
					{source}
					{view === ChartView.TradingView && (
						// The licence of the library asks for this notice and the link.
						<a
							href="https://www.tradingview.com/"
							target="_blank"
							rel="noreferrer"
							className="block text-faint underline-offset-4 hover:underline"
						>
							TradingView Lightweight Charts™, © 2025 TradingView, Inc.
						</a>
					)}
				</span>
				{size === ChartSize.Full && (
					<div className="flex flex-wrap items-center gap-2">
						<ChartViewSwitch view={view} />
						<Button
							variant="outline"
							size="sm"
							aria-expanded={isInWords}
							aria-controls={wordsId}
							onClick={() => setIsInWords(!isInWords)}
						>
							{isInWords ? "Hide the text" : "Show as text"}
						</Button>
					</div>
				)}
			</div>
			{isInWords && (
				<ChartInWords trade={trade} chart={chart} facts={facts} id={wordsId} />
			)}
		</>
	);
}

/** Why there are no candles, but only where the trader can do something about it. */
function MissingCandles({
	answer,
	isFetching,
	onRetry,
}: {
	answer: CandleAnswer | undefined;
	isFetching: boolean;
	onRetry: () => void;
}) {
	const note = (text: string, action?: ReactNode) => (
		<output className="block text-xs text-faint">
			{text} {action}
		</output>
	);
	if (isFetching) return note("Loading candles");
	if (answer?.status !== CandleStatus.None)
		return note(
			"Candles did not load.",
			<Button
				variant="link"
				size="sm"
				className="px-0 text-muted-foreground"
				onClick={onRetry}
			>
				Try again
			</Button>,
		);
	if (!answer.fix) return null;
	const { name } = BROKER_INFO[answer.fix.broker];
	const isNewKey = answer.fix.kind === CandleFix.NewKey;
	return note(
		isNewKey
			? `${name} does not let the saved key read candles.`
			: `${name} is not connected, so this trade has no candles.`,
		<Link
			to="/settings/brokers"
			className="inline-flex items-center text-muted-foreground underline-offset-4 hover:underline pointer-coarse:min-h-11"
		>
			{isNewKey ? "Check the key" : `Connect ${name}`}
		</Link>,
	);
}

function useChartData(trade: OwnedTrade, size: ChartSize, wasSeen: boolean) {
	const { data, isPending, isFetching, refetch } = useTradeCandles(
		trade,
		wasSeen,
	);
	const isAsked = canHaveCandles(trade);
	const hasChoice = isAsked && size === ChartSize.Full;
	const saved = useChartView(hasChoice);
	// The price line stays until the choice is known, so the wrong chart never shows first.
	const isReady = !hasChoice || !saved.isPending;
	const chart =
		isReady && data?.status === CandleStatus.Ready ? data.chart : null;
	return {
		answer: data,
		chart,
		facts: chart && candleFacts(trade, chart),
		// The small charts stay as they are, also when the trader chose TradingView.
		view: (hasChoice && saved.data) || ChartView.JotTrade,
		isAsked,
		isLoading: isFetching || isPending || !isReady,
		refetch,
	};
}

/** The candles around a trade, or the plain price line while there are none. */
export function TradeChart({
	trade,
	size = ChartSize.Full,
	height,
	className,
}: {
	trade: OwnedTrade;
	size?: ChartSize;
	/** Only for a card, which is as tall as the phone allows. */
	height?: number;
	className?: string;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const { answer, chart, facts, view, isAsked, isLoading, refetch } =
		useChartData(trade, size, useWasSeen(ref));
	const price = <TradePriceLine trade={trade} size={size} height={height} />;
	const candles = chart && facts && (
		<CandleChart
			trade={trade}
			chart={chart}
			facts={facts}
			size={size}
			height={height}
		/>
	);
	return (
		<div ref={ref} className={className}>
			<div
				style={{
					minHeight: isAsked && isLoading ? CHART_HEIGHT[size] : undefined,
				}}
			>
				{chart && view === ChartView.TradingView ? (
					<LazyTradingViewChart
						trade={trade}
						chart={chart}
						loading={price}
						fallback={candles}
					/>
				) : (
					(candles ?? price)
				)}
			</div>
			{isAsked && size !== ChartSize.Card && (
				<div className={cn("mt-2", CAPTION_ROOM[size])}>
					{chart && facts ? (
						<CandleCaption
							trade={trade}
							chart={chart}
							facts={facts}
							size={size}
							view={view}
						/>
					) : (
						<MissingCandles
							answer={answer}
							isFetching={isLoading}
							onRetry={() => void refetch()}
						/>
					)}
				</div>
			)}
		</div>
	);
}
