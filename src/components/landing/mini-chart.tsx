import { CANDLES, ENTRY, EXIT, PRICE_RANGE } from "@/lib/landing-candles";
import { cn } from "@/lib/utils";

const HEIGHT = 130;
const STEP = 8;
const yOf = (price: number) =>
	((PRICE_RANGE.high - price) / (PRICE_RANGE.high - PRICE_RANGE.low)) * HEIGHT;

/** The candles of one trade on a card. `isFlipped` turns the move over, for a trade that lost. */
export function MiniChart({ isFlipped }: { isFlipped: boolean }) {
	const moments = [ENTRY, EXIT];
	return (
		<svg
			viewBox={`0 0 ${CANDLES.length * STEP} ${HEIGHT}`}
			aria-hidden="true"
			className={cn("h-auto w-full", isFlipped && "-scale-y-100")}
		>
			{CANDLES.map(({ open, close, high, low }, at) => (
				<g
					key={at * STEP}
					className={
						close >= open !== isFlipped ? "fill-candle-up" : "fill-candle-down"
					}
				>
					<rect
						x={at * STEP + 3.5}
						y={yOf(high)}
						width={0.8}
						height={yOf(low) - yOf(high)}
					/>
					<rect
						x={at * STEP + 1.5}
						y={yOf(Math.max(open, close))}
						width={5}
						height={Math.max(1, Math.abs(yOf(open) - yOf(close)))}
					/>
				</g>
			))}
			{moments.map(({ at, price }) => (
				<circle
					key={at}
					cx={at * STEP + 4}
					cy={yOf(price)}
					r={3.5}
					strokeWidth={1.5}
					className={cn(
						"stroke-foreground",
						at === ENTRY.at ? "fill-background" : "fill-foreground",
					)}
				/>
			))}
		</svg>
	);
}
