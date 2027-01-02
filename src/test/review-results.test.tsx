// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ReviewResults } from "@/components/reviews/review-results";
import type { ReviewResultSnapshot, ReviewTradeSnapshot } from "@/lib/review";
import { TradeStatus } from "@/lib/trade";

const closed = (netPnl: string | null) =>
	({ status: TradeStatus.Closed, netPnl }) as ReviewTradeSnapshot;

function renderResults(
	trades: ReviewTradeSnapshot[],
	results: Partial<ReviewResultSnapshot> = {},
) {
	render(
		<ReviewResults
			results={{
				tradePnl: "0",
				adjustmentPnl: "0",
				tradingPnl: "0",
				netDeposits: "0",
				closedTradeCount: trades.length,
				missingPnlCount: 0,
				winRate: null,
				payoffRatio: null,
				...results,
			}}
			trades={trades}
			currency="USD"
			label="Results"
			unit="day"
		/>,
	);
	return screen.getByText("Win rate").nextElementSibling?.textContent;
}

afterEach(cleanup);

describe("ReviewResults", () => {
	it("counts a breakeven trade, and names it only when there is one", () => {
		expect(renderResults([closed("5"), closed("0")])).toBe(
			"— 1 win, 0 losses, 1 breakeven",
		);
		cleanup();
		expect(renderResults([closed("5"), closed("-2")])).toBe("— 1 win, 1 loss");
	});

	it("reports a trade without a saved result in its own line, not as breakeven", () => {
		expect(
			renderResults([closed("5"), closed(null)], {
				tradePnl: null,
				tradingPnl: null,
				missingPnlCount: 1,
			}),
		).toBe("— 1 win, 0 losses");
		expect(
			screen.getByText(/^1 closed trade without a saved result/),
		).toBeTruthy();
	});
});
