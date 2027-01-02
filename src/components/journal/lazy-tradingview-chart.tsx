import { CatchBoundary } from "@tanstack/react-router";
import { type ComponentProps, lazy, type ReactNode, Suspense } from "react";
import type { TradingViewChart } from "./tradingview-chart";

const Chart = lazy(() =>
	import("./tradingview-chart").then((module) => ({
		default: module.TradingViewChart,
	})),
);

/** Only a trader who chose TradingView loads its library. Without it, the JotTrade chart shows. */
export function LazyTradingViewChart({
	loading,
	fallback,
	...props
}: ComponentProps<typeof TradingViewChart> & {
	loading: ReactNode;
	fallback: ReactNode;
}) {
	return (
		<CatchBoundary
			getResetKey={() => props.trade.id}
			errorComponent={() => (
				<>
					{fallback}
					<output className="mt-2 block text-xs text-warning">
						{"The TradingView chart didn't load. Reload the page to try again."}
					</output>
				</>
			)}
		>
			<Suspense fallback={loading}>
				<Chart {...props} />
			</Suspense>
		</CatchBoundary>
	);
}
