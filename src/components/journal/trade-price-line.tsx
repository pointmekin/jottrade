import type { ExecutionFill } from "@/db/positions";
import { useOpenPosition } from "@/hooks/use-broker";
import { useDayClock } from "@/hooks/use-day-clock";
import { usePositionExecutions } from "@/hooks/use-position-executions";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import { ExecutionKind } from "@/lib/position";
import {
	ChartSize,
	levelName,
	type Moment,
	momentName,
	priceScale,
} from "@/lib/price-chart";
import { type Trade, TradeStatus } from "@/lib/trade";
import {
	hasPriceLine,
	knownPrices,
	type PriceLevel,
	PriceLevelKind,
	priceLevels,
} from "@/lib/trade-story";
import { axisTimeText, isSameDate } from "@/lib/trade-time";
import { cn } from "@/lib/utils";
import { PriceFrame } from "./price-frame";

/** Where the first and the last known moment sit, in percent of the width. */
const START = 6;
const END = 74;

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

function describe(
	levels: PriceLevel[],
	moments: Moment[],
	trade: Trade,
	timeZone: string,
) {
	const prices = levels.map(
		(level) =>
			`${levelName(level, moments)} ${formatInstrumentPrice(level.text, trade.symbol)}`,
	);
	const times = moments.map(
		(moment) =>
			`${momentName(moment).toLowerCase()} on ${axisTimeText(moment.at, false, timeZone)}`,
	);
	return [prices.join("; "), times.join("; ")].filter(Boolean).join(". ");
}

/**
 * The plan and the recorded points of one trade without candles. Nothing joins the points:
 * a line between them would claim a price movement nobody recorded.
 */
export function TradePriceLine({
	trade,
	size = ChartSize.Full,
	height,
}: {
	trade: Trade & { portfolioId: number };
	size?: ChartSize;
	height?: number;
}) {
	const { timeZone } = useDayClock(trade.portfolioId);
	const { moments, now } = useKnownMoments(trade);
	const levels = priceLevels(trade, now);
	if (!hasPriceLine(trade, now)) return null;

	const yOf = priceScale(
		[
			...levels.map((level) => level.price),
			...moments.map((moment) => moment.price),
		],
		size,
		height,
	);
	const first = moments[0]?.at.getTime() ?? 0;
	const last = moments.at(-1)?.at.getTime() ?? 0;
	const xOf = (at: Date) =>
		last === first
			? START
			: START + ((at.getTime() - first) / (last - first)) * (END - START);
	const isOneDay = isSameDate(new Date(first), new Date(last), timeZone);
	const axis = [...new Set([moments[0], moments.at(-1)])].filter(
		(moment) => moment !== undefined,
	);

	return (
		<div role="img" aria-label={describe(levels, moments, trade, timeZone)}>
			<PriceFrame
				trade={trade}
				size={size}
				height={height}
				levels={levels}
				moments={moments}
				yOf={yOf}
				xOf={xOf}
				open={{
					from: START,
					to: trade.status === TradeStatus.Closed ? END : 100,
				}}
			/>
			{size === ChartSize.Full && (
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
							{axisTimeText(moment.at, isOneDay, timeZone)}
						</span>
					))}
				</div>
			)}
		</div>
	);
}
