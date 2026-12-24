import type { ExecutionFill } from "@/db/positions";
import { useOpenPosition } from "@/hooks/use-broker";
import { usePositionExecutions } from "@/hooks/use-position-executions";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { ExecutionKind } from "@/lib/position";
import { type Trade, TradeStatus } from "@/lib/trade";
import {
	hasPriceLine,
	knownPrices,
	type PriceLevel,
	PriceLevelKind,
	planDistances,
	priceLevels,
	spreadLabels,
} from "@/lib/trade-story";
import { axisTimeText } from "@/lib/trade-time";
import { cn } from "@/lib/utils";

const HEIGHT = 256;
const EDGE = 20;
const LABEL_GAP = 34;
/** Where the first and the last known moment sit, in percent of the width. */
const START = 6;
const END = 74;

const LEVEL_NAME: Record<PriceLevelKind, string> = {
	[PriceLevelKind.Stop]: "Stop",
	[PriceLevelKind.MovedStop]: "Moved stop",
	[PriceLevelKind.Entry]: "Entry",
	[PriceLevelKind.Exit]: "Exit",
	[PriceLevelKind.Target]: "Target",
	[PriceLevelKind.Now]: "Last price",
};

type Moment = {
	kind: PriceLevelKind;
	at: Date;
	price: number;
	/** Only for a point that no level names: the partial exit of an open trade. */
	label?: string;
};

const AVERAGED: Partial<Record<PriceLevelKind, string>> = {
	[PriceLevelKind.Entry]: "Average entry",
	[PriceLevelKind.Exit]: "Average exit",
};

function levelName(level: PriceLevel, moments: Moment[]) {
	const isAverage = (kind: PriceLevelKind) =>
		moments.filter((moment) => moment.kind === kind).length > 1;
	const names = level.kinds.map(
		(kind) => (isAverage(kind) && AVERAGED[kind]) || LEVEL_NAME[kind],
	);
	return names
		.map((name, index) => (index ? name.toLowerCase() : name))
		.join(", ");
}

const momentOfFill = (fill: ExecutionFill): Moment => ({
	kind:
		fill.kind === ExecutionKind.Entry
			? PriceLevelKind.Entry
			: PriceLevelKind.Exit,
	at: new Date(fill.executedAt),
	price: Number(fill.price),
});

function momentsOfFills(fills: ExecutionFill[], trade: Trade): Moment[] {
	const exits = fills.filter((fill) => fill.kind === ExecutionKind.Exit);
	const isNamed = trade.status === TradeStatus.Open && exits.length === 1;
	return fills.map((fill) => ({
		...momentOfFill(fill),
		label:
			isNamed && fill === exits[0]
				? `Exit ${formatInstrumentPrice(fill.price, trade.symbol)}`
				: undefined,
	}));
}

/** Only recorded points: the fills, or the entry and the exit of a trade without fill rows. */
function useKnownMoments(trade: Trade & { portfolioId: number }) {
	const hasFills = Boolean(trade.executionCount);
	const isOpen = trade.status === TradeStatus.Open;
	const executions = usePositionExecutions(trade.id, hasFills);
	const position = useOpenPosition(trade.portfolioId, trade.id, isOpen);
	const last = isOpen ? position.data : null;
	const { entry, exit } = knownPrices(trade);
	const moments: Moment[] = [];
	if (trade.status === TradeStatus.Pending) return { moments, now: null };
	if (hasFills) {
		moments.push(...momentsOfFills(executions.data?.fills ?? [], trade));
	} else {
		if (entry)
			moments.push({
				kind: PriceLevelKind.Entry,
				at: new Date(trade.entryDate),
				price: entry.price,
			});
		if (exit && trade.exitDate)
			moments.push({
				kind: PriceLevelKind.Exit,
				at: new Date(trade.exitDate),
				price: exit.price,
			});
	}
	if (last?.price && last.readAt)
		moments.push({
			kind: PriceLevelKind.Now,
			at: new Date(last.readAt),
			price: Number(last.price),
		});
	return {
		moments: moments.sort((a, b) => a.at.getTime() - b.at.getTime()),
		now: last?.price ?? null,
	};
}

function scaleOf(prices: number[]) {
	const high = Math.max(...prices);
	const low = Math.min(...prices);
	return (price: number) =>
		high === low
			? HEIGHT / 2
			: EDGE + ((high - price) / (high - low)) * (HEIGHT - 2 * EDGE);
}

function describe(levels: PriceLevel[], moments: Moment[], trade: Trade) {
	const prices = levels.map(
		(level) =>
			`${levelName(level, moments)} ${formatInstrumentPrice(level.text, trade.symbol)}`,
	);
	const times = moments.map(
		({ kind, at, label }) =>
			`${(label ?? LEVEL_NAME[kind]).toLowerCase()} on ${axisTimeText(at, false)}`,
	);
	return [prices.join("; "), times.join("; ")].filter(Boolean).join(". ");
}

function PlanArea({
	from,
	to,
	right,
	className,
}: {
	from: number;
	to: number;
	right: number;
	className: string;
}) {
	return (
		<div
			className={cn("absolute", className)}
			style={{
				top: Math.min(from, to),
				height: Math.abs(from - to),
				left: `${START}%`,
				right: `${right}%`,
			}}
		/>
	);
}

/**
 * The plan and the recorded points of one trade. The app has no candles before #144, so
 * nothing joins the points: a line between them would claim a price movement nobody recorded.
 */
export function TradePriceLine({
	trade,
}: {
	trade: Trade & { portfolioId: number };
}) {
	const { moments, now } = useKnownMoments(trade);
	const levels = priceLevels(trade, now);
	if (!hasPriceLine(trade, now)) return null;

	const yOf = scaleOf([
		...levels.map((level) => level.price),
		...moments.map((moment) => moment.price),
	]);
	const first = moments[0]?.at.getTime() ?? 0;
	const last = moments.at(-1)?.at.getTime() ?? 0;
	const xOf = (at: Date) =>
		last === first
			? START
			: START + ((at.getTime() - first) / (last - first)) * (END - START);
	const { entry, stop, target } = knownPrices(trade);
	const { toStop, toTarget } = planDistances(trade);
	const areaRight = trade.status === TradeStatus.Closed ? 100 - END : 0;
	const labels = spreadLabels(
		levels.map((level) => yOf(level.price)),
		LABEL_GAP,
		HEIGHT - EDGE,
	);
	const isOneDay =
		new Date(first).toDateString() === new Date(last).toDateString();
	const axis = [...new Set([moments[0], moments.at(-1)])].filter(
		(moment) => moment !== undefined,
	);

	return (
		<div
			role="img"
			aria-label={describe(levels, moments, trade)}
			className="mt-6"
		>
			<div className="flex">
				<div className="relative min-w-0 flex-1" style={{ height: HEIGHT }}>
					{entry && stop && toStop && (
						<PlanArea
							from={yOf(entry.price)}
							to={yOf(stop.price)}
							right={areaRight}
							className="bg-destructive-wash"
						/>
					)}
					{entry && target && toTarget && (
						<PlanArea
							from={yOf(entry.price)}
							to={yOf(target.price)}
							right={areaRight}
							className="bg-success-wash"
						/>
					)}
					{levels.map((level) => (
						<div
							key={level.price}
							className="absolute right-0 border-t border-dashed border-input"
							style={{ top: yOf(level.price), left: `${START}%` }}
						/>
					))}
					{moments.map((moment) => (
						<span
							key={`${moment.kind}-${moment.at.getTime()}-${moment.price}`}
							className={cn(
								"absolute size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px]",
								moment.kind === PriceLevelKind.Entry
									? "border-foreground bg-background"
									: "border-background bg-foreground ring-1 ring-foreground",
							)}
							style={{ top: yOf(moment.price), left: `${xOf(moment.at)}%` }}
						>
							{moment.label && (
								<span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap text-xs text-muted-foreground">
									{moment.label}
								</span>
							)}
						</span>
					))}
				</div>
				<div
					className="relative w-[100px] shrink-0 text-xs"
					style={{ height: HEIGHT }}
				>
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
								{formatInstrumentPrice(level.text, trade.symbol)}
							</div>
						</div>
					))}
				</div>
			</div>
			<div className="relative mr-[100px] h-5 text-xs text-faint">
				{axis.map((moment, index) => (
					<span
						key={moment.at.getTime()}
						className={cn(
							"absolute whitespace-nowrap",
							index > 0 && "-translate-x-1/2",
						)}
						style={{ left: `${index ? xOf(moment.at) : START - 2}%` }}
					>
						{axisTimeText(moment.at, isOneDay)}
					</span>
				))}
			</div>
		</div>
	);
}
