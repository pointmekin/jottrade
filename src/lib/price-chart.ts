import { type PriceLevel, PriceLevelKind } from "./trade-story";

/** Full: with the names, the prices and the times. Small: with the names. Panel shows only the shape. Card: as tall as its place. */
export const ChartSize = {
	Full: "full",
	Panel: "panel",
	Small: "small",
	Card: "card",
} as const;
export type ChartSize = (typeof ChartSize)[keyof typeof ChartSize];

export const CHART_HEIGHT: Record<ChartSize, number> = {
	[ChartSize.Full]: 256,
	[ChartSize.Panel]: 112,
	[ChartSize.Small]: 104,
	[ChartSize.Card]: 118,
};
export const CHART_EDGE: Record<ChartSize, number> = {
	[ChartSize.Full]: 24,
	[ChartSize.Panel]: 8,
	[ChartSize.Small]: 6,
	[ChartSize.Card]: 15,
};
export const LEVEL_NAME: Record<PriceLevelKind, string> = {
	[PriceLevelKind.Stop]: "Stop",
	[PriceLevelKind.MovedStop]: "Moved stop",
	[PriceLevelKind.Entry]: "Entry",
	[PriceLevelKind.Exit]: "Exit",
	[PriceLevelKind.Target]: "Target",
	[PriceLevelKind.Now]: "Last price",
};

const AVERAGED: Partial<Record<PriceLevelKind, string>> = {
	[PriceLevelKind.Entry]: "Average entry",
	[PriceLevelKind.Exit]: "Average exit",
};

export type Moment = {
	kind: PriceLevelKind;
	at: Date;
	price: number;
	/** Only for a point that no level names: the partial exit of an open trade. */
	label?: string;
};

export const momentName = ({ kind, label }: Moment) =>
	label ?? LEVEL_NAME[kind];

export function levelName(level: PriceLevel, moments: Moment[]) {
	const isAverage = (kind: PriceLevelKind) =>
		moments.filter((moment) => moment.kind === kind).length > 1;
	const names = level.kinds.map(
		(kind) => (isAverage(kind) && AVERAGED[kind]) || LEVEL_NAME[kind],
	);
	return names
		.map((name, index) => (index ? name.toLowerCase() : name))
		.join(", ");
}

/** From a price to pixels from the top. */
export function priceScale(
	prices: number[],
	size: ChartSize,
	height = CHART_HEIGHT[size],
) {
	const edge = CHART_EDGE[size];
	const high = Math.max(...prices);
	const low = Math.min(...prices);
	return (price: number) =>
		high === low
			? height / 2
			: edge + ((high - price) / (high - low)) * (height - 2 * edge);
}
