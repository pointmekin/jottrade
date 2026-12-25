import { ArrowDown, MoveRight } from "lucide-react";
import type { ReactNode } from "react";
import { useDayClock } from "@/hooks/use-day-clock";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { resolveInstrumentSpec } from "@/lib/instruments";
import { METRIC_TONE_CLASS, MetricTone } from "@/lib/metric";
import { type Trade, TradeStatus } from "@/lib/trade";
import { heldText, knownPrices, planDistances } from "@/lib/trade-story";
import { axisTimeText } from "@/lib/trade-time";
import { cn } from "@/lib/utils";

function Stop({
	label,
	price,
	time,
	className,
}: {
	label: string;
	price: string;
	time: string | null;
	className?: string;
}) {
	return (
		<div className={cn("min-w-0", className)}>
			<p className="text-sm text-muted-foreground">{label}</p>
			<p className="text-xl font-medium break-words">{price}</p>
			{time && <p className="text-sm text-muted-foreground">{time}</p>}
		</div>
	);
}

const toneOfMove = (move: number) => {
	if (move === 0) return MetricTone.Neutral;
	return move > 0 ? MetricTone.Positive : MetricTone.Negative;
};

/** Pips for a currency pair, and the price itself for the rest. */
function distanceText(symbol: string, move: number) {
	const { kind, pipSize } = resolveInstrumentSpec(symbol);
	const distance = Math.abs(move);
	if (kind === "FOREX" && pipSize) {
		const pips = distance / pipSize;
		// The page shows prices in whole pips, so a part of a pip only matters for a small move.
		return `${Number(pips.toFixed(pips < 10 ? 1 : 0))} pips`;
	}
	// A price is a binary float, so the difference has noise in its last digits.
	return formatInstrumentPrice(Number(distance.toPrecision(12)), symbol);
}

/** How far the price went from the entry, and if that was good for this side. */
function moveText(trade: Trade): ReactNode {
	const { entry, exit } = knownPrices(trade);
	const { move } = planDistances(trade);
	if (!entry || !exit || move === null) return null;
	if (move === 0) return "Price did not move";
	const direction = exit.price > entry.price ? "rose" : "fell";
	return (
		<span className={METRIC_TONE_CLASS[toneOfMove(move)]}>
			{`Price ${direction} ${distanceText(trade.symbol, move)}, ${move > 0 ? "your way" : "against you"}`}
		</span>
	);
}

/** From the entry to the exit, in the order that it happened. */
export function TradePath({ trade }: { trade: Trade }) {
	const { timeZone } = useDayClock(trade.portfolioId);
	const time = (date: Date | null) =>
		date && axisTimeText(new Date(date), false, timeZone);
	const isClosed = trade.status === TradeStatus.Closed;
	const isPending = trade.status === TradeStatus.Pending;
	const held = isClosed ? heldText(trade.entryDate, trade.exitDate) : null;
	return (
		<div className="grid gap-x-5 gap-y-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center">
			<Stop
				label={isPending ? "Planned entry" : "Entry"}
				price={formatInstrumentPrice(trade.entryPrice, trade.symbol)}
				time={isPending ? null : time(trade.entryDate)}
			/>
			<div className="flex items-center gap-3 text-sm sm:flex-col sm:gap-1 sm:text-center">
				<ArrowDown
					aria-hidden
					className="size-4 shrink-0 text-faint sm:hidden"
				/>
				<p>{moveText(trade)}</p>
				<div
					aria-hidden="true"
					className="hidden w-full items-center text-faint sm:flex"
				>
					<span className="-mr-2 h-px flex-1 bg-input" />
					<MoveRight strokeWidth={1.5} className="size-5 shrink-0" />
				</div>
				{held && <p className="text-muted-foreground">{`Held ${held}`}</p>}
			</div>
			{isClosed ? (
				<Stop
					label="Exit"
					price={formatInstrumentPrice(trade.exitPrice, trade.symbol)}
					time={time(trade.exitDate)}
				/>
			) : (
				<p className="text-sm text-muted-foreground">
					{isPending ? "Not filled yet" : "Still open"}
				</p>
			)}
		</div>
	);
}
