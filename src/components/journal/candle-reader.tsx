import type { ComponentProps, KeyboardEvent } from "react";
import { formatInstrumentPrice } from "@/lib/instrument-price";
import type { Candle } from "@/lib/trade-candles";
import { axisTimeText } from "@/lib/trade-time";
import { cn } from "@/lib/utils";

const KEY_STEP: Record<string, number> = {
	ArrowLeft: -1,
	ArrowDown: -1,
	ArrowRight: 1,
	ArrowUp: 1,
	PageDown: -10,
	PageUp: 10,
};

function candleText(
	[start, ...prices]: Candle,
	symbol: string,
	timeZone: string,
) {
	const [open, high, low, close] = prices.map(
		// The axis already says which currency the prices are in.
		(price) => formatInstrumentPrice(price, symbol).split(" ")[0],
	);
	return {
		time: axisTimeText(new Date(start), false, timeZone),
		prices: [
			["Open", open],
			["High", high],
			["Low", low],
			["Close", close],
		],
	};
}

type Words = { symbol: string; timeZone: string };

/** The time and the four prices of one candle, in one line. */
export function CandlePrices({
	candle,
	symbol,
	timeZone,
	className,
}: Words & { candle: Candle; className?: string }) {
	const text = candleText(candle, symbol, timeZone);
	return (
		<div
			aria-hidden="true"
			className={cn(
				"pointer-events-none flex flex-wrap gap-x-2 text-xs whitespace-nowrap text-muted-foreground max-sm:gap-x-1.5 max-sm:text-[11px]",
				className,
			)}
		>
			<span className="text-foreground">{text.time}</span>
			{text.prices.map(([name, price]) => (
				<span key={name}>
					<span className="text-faint">{name[0]}</span> {price}
				</span>
			))}
		</div>
	);
}

/** Reads the candles one by one from the keyboard, and to a screen reader. */
export function CandleSlider({
	candles,
	symbol,
	timeZone,
	chosen,
	onChoose,
	className,
	...pointer
}: Words & {
	candles: Candle[];
	chosen: number | null;
	onChoose: (index: number | null) => void;
} & Pick<
		ComponentProps<"div">,
		"className" | "onPointerDown" | "onPointerMove" | "onPointerLeave"
	>) {
	const last = candles.length - 1;
	const index = chosen ?? last;
	const text = candleText(candles[index], symbol, timeZone);
	const onKeyDown = (event: KeyboardEvent) => {
		const step = KEY_STEP[event.key];
		let next = step === undefined ? undefined : index + step;
		if (event.key === "Home") next = 0;
		if (event.key === "End") next = last;
		if (next === undefined) return;
		event.preventDefault();
		onChoose(Math.min(Math.max(next, 0), last));
	};
	return (
		<div
			role="slider"
			tabIndex={0}
			aria-label="Candle"
			aria-valuemin={1}
			aria-valuemax={candles.length}
			aria-valuenow={index + 1}
			aria-valuetext={`${text.time}. ${text.prices.map((one) => one.join(" ")).join(", ")}`}
			className={cn("absolute inset-0 rounded-sm", className)}
			onFocus={() => onChoose(index)}
			onBlur={() => onChoose(null)}
			onKeyDown={onKeyDown}
			{...pointer}
		/>
	);
}
