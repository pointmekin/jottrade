import { Link } from "@tanstack/react-router";
import { type ReactNode, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useDayClock } from "@/hooks/use-day-clock";
import { canHaveCandles, useTradeCandles } from "@/hooks/use-trade-candles";
import { useTradeMistake } from "@/hooks/use-trade-mistake";
import { useWasSeen } from "@/hooks/use-was-seen";
import { BROKER_INFO } from "@/lib/broker";
import {
	type CandleFacts,
	candleFacts,
	candleRows,
	candleSentences,
} from "@/lib/candle-facts";
import { CHART_HEIGHT, ChartSize } from "@/lib/price-chart";
import { EARLY_EXIT, mistakeLabel, type Trade, TradeStatus } from "@/lib/trade";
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
import { TradePriceLine } from "./trade-price-line";

type OwnedTrade = Trade & { portfolioId: number };

/** Kept free from the start, so nothing moves when the candles come. */
const CAPTION_ROOM: Record<ChartSize, string> = {
	[ChartSize.Full]: "min-h-[116px] sm:min-h-16",
	[ChartSize.Panel]: "min-h-20",
	[ChartSize.Small]: "min-h-8",
};

/** Offered when the price went on to the target. Only the trader sets it, and can take it back. */
function EarlyExit({ trade }: { trade: Trade }) {
	const { chosen, choose, error, isOffline } = useTradeMistake(trade);
	const isMarked = mistakeLabel(chosen) === mistakeLabel(EARLY_EXIT);
	// A trade has one mistake. The offer must not replace the one that the trader chose.
	const isOffered = !chosen || isMarked;
	const markedText = isOffline
		? "Not saved yet. You are offline."
		: "Marked as early exit.";
	return (
		<span className="inline-flex flex-wrap items-center gap-x-2">
			{isMarked && markedText}
			{isOffered && (
				<Button
					variant="link"
					size="sm"
					className="px-0 text-sm"
					onClick={() => choose(isMarked ? "" : EARLY_EXIT)}
				>
					{isMarked ? "Undo" : "Mark as early exit"}
				</Button>
			)}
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

function CandleCaption({
	trade,
	chart,
	facts,
	size,
}: {
	trade: OwnedTrade;
	chart: TradeCandles;
	facts: CandleFacts;
	size: ChartSize;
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
			<div className="flex flex-wrap items-center gap-x-3 text-xs text-faint">
				<span>{source}</span>
				{size === ChartSize.Full && (
					<Button
						variant="link"
						size="sm"
						className="px-0 text-muted-foreground"
						aria-expanded={isInWords}
						aria-controls={wordsId}
						onClick={() => setIsInWords(!isInWords)}
					>
						{isInWords ? "Hide the text" : "Show as text"}
					</Button>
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
			className="inline-flex items-center text-muted-foreground underline-offset-4 hover:underline pointer-coarse:min-h-9"
		>
			{isNewKey ? "Check the key" : `Connect ${name}`}
		</Link>,
	);
}

/** The candles around a trade, or the plain price line while there are none. */
export function TradeChart({
	trade,
	size = ChartSize.Full,
	className,
}: {
	trade: OwnedTrade;
	size?: ChartSize;
	className?: string;
}) {
	const ref = useRef<HTMLDivElement>(null);
	const { data, isPending, isFetching, refetch } = useTradeCandles(
		trade,
		useWasSeen(ref),
	);
	const isAsked = canHaveCandles(trade);
	const chart = data?.status === CandleStatus.Ready ? data.chart : null;
	const facts = chart && candleFacts(trade, chart);
	return (
		<div ref={ref} className={className}>
			<div
				style={{
					minHeight: isAsked && isPending ? CHART_HEIGHT[size] : undefined,
				}}
			>
				{chart && facts ? (
					<CandleChart trade={trade} chart={chart} facts={facts} size={size} />
				) : (
					<TradePriceLine trade={trade} size={size} />
				)}
			</div>
			{isAsked && (
				<div className={cn("mt-2", CAPTION_ROOM[size])}>
					{chart && facts ? (
						<CandleCaption
							trade={trade}
							chart={chart}
							facts={facts}
							size={size}
						/>
					) : (
						<MissingCandles
							answer={data}
							isFetching={isFetching || isPending}
							onRetry={() => void refetch()}
						/>
					)}
				</div>
			)}
		</div>
	);
}
