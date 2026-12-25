type Point = [at: Date, price: number];

/** The price of one instrument over time. Null while its market is closed. */
export type PricePath = (at: number) => number | null;

const SAMPLES = 12;
const WAVES = 5;

/** A price that goes exactly through the points, with small waves between them. */
export function pathThrough(points: Point[], wave = 0.12): PricePath {
	const known = points
		.map(([at, price]) => ({ at: at.getTime(), price }))
		.sort((a, b) => a.at - b.at);
	return (at) => {
		const next = known.findIndex((point) => point.at >= at);
		if (next === -1) return known[known.length - 1].price;
		if (next === 0) return known[0].price;
		const [from, to] = [known[next - 1], known[next]];
		const share = (at - from.at) / (to.at - from.at);
		const height = Math.abs(to.price - from.price) * wave;
		return (
			from.price +
			(to.price - from.price) * share +
			Math.sin(share * Math.PI * 2 * WAVES) * height
		);
	};
}

export type FakeCandle = {
	time: number;
	open: number;
	high: number;
	low: number;
	close: number;
};

/** The candles that open from `from` until before `to`. A time without a price has no candle. */
export function candlesOf(
	path: PricePath,
	size: number,
	from: number,
	to: number,
): FakeCandle[] {
	const candles: FakeCandle[] = [];
	const digits = (price: number) => Number(price.toPrecision(7));
	for (let time = Math.ceil(from / size) * size; time < to; time += size) {
		const prices = Array.from({ length: SAMPLES + 1 }, (_, index) =>
			path(time + (index * size) / SAMPLES),
		).flatMap((price) => (price === null ? [] : [digits(price)]));
		if (prices.length <= SAMPLES) continue;
		candles.push({
			time,
			open: prices[0],
			high: Math.max(...prices),
			low: Math.min(...prices),
			close: prices[SAMPLES],
		});
	}
	return candles;
}
