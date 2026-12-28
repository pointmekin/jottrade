/** Invented candles around one long trade in gold, for the landing page. */
export type Candle = { open: number; close: number; high: number; low: number };

const CLOSES = [
	4438.2, 4441.5, 4439.8, 4443.9, 4447.6, 4445.1, 4448.8, 4446.4, 4443.2,
	4446.2, 4444.1, 4447.9, 4451.6, 4450.2, 4454.8, 4453.1, 4457.5, 4461.9,
	4460.3, 4464.7, 4463.2, 4467.8, 4466.1, 4462.4, 4463.9, 4459.7, 4461.4,
	4457.2, 4452.9, 4454.6, 4449.3, 4446.8, 4448.1, 4443.5,
];
/** How far each candle reaches past its body, up and down. */
const REACH = [1.1, 2.3, 0.7, 1.8, 1.4, 2.6, 0.9];

export const CANDLES: Candle[] = CLOSES.slice(1).map((close, index) => {
	const open = CLOSES[index];
	return {
		open,
		close,
		high: Math.max(open, close) + REACH[index % REACH.length],
		low: Math.min(open, close) - REACH[(index + 3) % REACH.length],
	};
});

export const ENTRY = { at: 8, price: 4446.2 };
export const EXIT = { at: 25, price: 4461.4 };
export const STOP = 4437.8;

const highs = CANDLES.map(({ high }) => high);
const heldHighs = highs.slice(ENTRY.at + 1, EXIT.at + 1);
export const BEST = {
	price: Math.max(...heldHighs),
	at: ENTRY.at + 1 + heldHighs.indexOf(Math.max(...heldHighs)),
};
export const KEPT_PERCENT = Math.round(
	((EXIT.price - ENTRY.price) / (BEST.price - ENTRY.price)) * 100,
);
export const PRICE_RANGE = {
	low: Math.min(STOP, ...CANDLES.map(({ low }) => low)) - 2,
	high: Math.max(...highs) + 2,
};
