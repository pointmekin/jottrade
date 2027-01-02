import { z } from "zod";

/** How the trade page draws the candles around a trade. */
export const ChartView = {
	JotTrade: "jottrade",
	TradingView: "tradingview",
} as const;
export type ChartView = (typeof ChartView)[keyof typeof ChartView];

export const CHART_VIEW_NAME: Record<ChartView, string> = {
	[ChartView.JotTrade]: "JotTrade",
	[ChartView.TradingView]: "TradingView",
};

export const chartViewSchema = z.enum(ChartView);
