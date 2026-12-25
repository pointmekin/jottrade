import type { ReactNode } from "react";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import {
	CHART_EDGE,
	CHART_HEIGHT,
	ChartSize,
	levelName,
	type Moment,
} from "@/lib/price-chart";
import type { Trade } from "@/lib/trade";
import {
	knownPrices,
	type PriceLevel,
	PriceLevelKind,
	planDistances,
	spreadLabels,
} from "@/lib/trade-story";
import { cn } from "@/lib/utils";

const LABEL_GAP = 34;

/** Places in percent of the width. */
type Span = { from: number; to: number };

function PlanArea({
	top,
	bottom,
	span,
	className,
}: {
	top: number;
	bottom: number;
	span: Span;
	className: string;
}) {
	return (
		<div
			className={cn("absolute", className)}
			style={{
				top: Math.min(top, bottom),
				height: Math.abs(top - bottom),
				left: `${span.from}%`,
				right: `${100 - span.to}%`,
			}}
		/>
	);
}

/** The risk and the reward of the plan, for the time that the trade was open. */
function PlanAreas({
	trade,
	yOf,
	span,
}: {
	trade: Trade;
	yOf: (price: number) => number;
	span: Span;
}) {
	const { entry, stop, target } = knownPrices(trade);
	const { toStop, toTarget } = planDistances(trade);
	return (
		<>
			{entry && stop && toStop && (
				<PlanArea
					top={yOf(entry.price)}
					bottom={yOf(stop.price)}
					span={span}
					className="bg-destructive-wash"
				/>
			)}
			{entry && target && toTarget && (
				<PlanArea
					top={yOf(entry.price)}
					bottom={yOf(target.price)}
					span={span}
					className="bg-success-wash"
				/>
			)}
		</>
	);
}

function MomentDot({
	moment,
	left,
	top,
	isFull,
}: {
	moment: Moment;
	left: number;
	top: number;
	isFull: boolean;
}) {
	return (
		<span
			className={cn(
				"absolute -translate-x-1/2 -translate-y-1/2 rounded-full",
				isFull ? "size-[11px] border-[2.5px]" : "size-[7px] border-[1.5px]",
				moment.kind === PriceLevelKind.Entry
					? "border-foreground bg-background"
					: "border-background bg-foreground ring-1 ring-foreground",
			)}
			style={{ top, left: `${left}%` }}
		>
			{isFull && moment.label && (
				<span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs text-muted-foreground">
					{moment.label}
				</span>
			)}
		</span>
	);
}

function LevelLabels({
	levels,
	moments,
	symbol,
	yOf,
}: {
	levels: PriceLevel[];
	moments: Moment[];
	symbol: string;
	yOf: (price: number) => number;
}) {
	const height = CHART_HEIGHT[ChartSize.Full];
	const labels = spreadLabels(
		levels.map((level) => yOf(level.price)),
		LABEL_GAP,
		height - CHART_EDGE[ChartSize.Full],
	);
	return (
		<div className="relative w-[100px] shrink-0 text-xs" style={{ height }}>
			{levels.map((level, index) => (
				<div
					key={level.price}
					className="absolute left-2 -translate-y-1/2 leading-[15px]"
					style={{ top: labels[index] }}
				>
					<div className="whitespace-nowrap text-faint">
						{levelName(level, moments)}
					</div>
					<div className="whitespace-nowrap text-muted-foreground">
						{formatInstrumentPrice(level.text, symbol)}
					</div>
				</div>
			))}
		</div>
	);
}

/** The plan, the levels and the fills of a trade. The price line and the candles share it, so they look the same. */
export function PriceFrame({
	trade,
	size,
	levels,
	moments,
	yOf,
	xOf,
	open,
	children,
}: {
	trade: Trade;
	size: ChartSize;
	levels: PriceLevel[];
	moments: Moment[];
	yOf: (price: number) => number;
	xOf: (at: Date) => number;
	/** The time that the trade was open. */
	open: Span;
	/** The candles, between the plan and the fills. */
	children?: ReactNode;
}) {
	const isFull = size === ChartSize.Full;
	return (
		<div className="flex">
			<div
				className="relative min-w-0 flex-1"
				style={{ height: CHART_HEIGHT[size] }}
			>
				<PlanAreas trade={trade} yOf={yOf} span={open} />
				{isFull &&
					levels.map((level) => (
						<div
							key={level.price}
							className="absolute right-0 border-t border-dashed border-input"
							style={{ top: yOf(level.price), left: `${open.from}%` }}
						/>
					))}
				{children}
				{moments.map((moment) => (
					<MomentDot
						key={`${moment.kind}-${moment.at.getTime()}-${moment.price}`}
						moment={moment}
						left={xOf(moment.at)}
						top={yOf(moment.price)}
						isFull={isFull}
					/>
				))}
			</div>
			{isFull && (
				<LevelLabels
					levels={levels}
					moments={moments}
					symbol={trade.symbol}
					yOf={yOf}
				/>
			)}
		</div>
	);
}
