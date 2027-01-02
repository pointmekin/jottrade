export const BarTone = {
	Gain: "fill-success",
	Loss: "fill-destructive",
	Neutral: "fill-foreground",
} as const;
type BarTone = (typeof BarTone)[keyof typeof BarTone];

export type Bar = {
	name: string;
	/** The number as the app writes it. */
	shows: string;
	/** From 0 to 1. Without it, the number is not known. */
	share?: number;
	tone: BarTone;
};

export const BAR_ROW = 46;
