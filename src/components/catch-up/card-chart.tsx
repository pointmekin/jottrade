import { useLayoutEffect, useRef, useState } from "react";
import { TradeChart } from "@/components/journal/trade-chart";
import { ChartSize } from "@/lib/price-chart";
import { hasPriceLine } from "@/lib/trade-story";
import type { CatchUpTrade } from "@/server/catchUpActions";

/** The chart takes the room that the words leave, so the card fits on one phone screen. */
export function CardChart({ trade }: { trade: CatchUpTrade }) {
	const ref = useRef<HTMLDivElement>(null);
	const [height, setHeight] = useState<number>();
	useLayoutEffect(() => {
		const element = ref.current;
		if (!element) return;
		const measure = () => setHeight(element.clientHeight || undefined);
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	if (!hasPriceLine(trade)) return null;
	return (
		<div
			ref={ref}
			className="relative max-h-[300px] flex-[1_0_118px] overflow-hidden"
		>
			<TradeChart
				trade={trade}
				size={ChartSize.Card}
				height={height}
				className="absolute inset-x-0 top-0"
			/>
		</div>
	);
}
