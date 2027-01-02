export type BarScale = { min: number; max: number };

/** The shared zero line of some bars. */
export const scaleOf = (values: number[]): BarScale => ({
	min: Math.min(0, ...values),
	max: Math.max(0, ...values),
});
