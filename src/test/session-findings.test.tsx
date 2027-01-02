// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SessionFindings } from "@/components/dashboard/session-findings";
import { type FormatMoney, formatMoney } from "@/lib/currency";
import { DEFAULT_SESSIONS, sessionGroups } from "@/lib/trading-session";

vi.mock("@/components/dashboard/add-to-review-button", () => ({
	AddToReviewButton: ({ text }: { text: (format: FormatMoney) => string }) => (
		<button type="button">{text(formatMoney)}</button>
	),
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

const ids = (from: number, count: number) =>
	Array.from({ length: count }, (_, i) => from + i);

const [asia, london, newYork, other] = sessionGroups(DEFAULT_SESSIONS);
const sessions = [
	{ ...asia, tradeIds: ids(1, 24), count: 24, avgPnl: -8.5, difference: -18.5 },
	{ ...london, tradeIds: ids(100, 3), count: 3, avgPnl: 40, difference: null },
	{ ...newYork, tradeIds: ids(200, 33), count: 33, avgPnl: 25, difference: 15 },
	{ ...other, tradeIds: [], count: 0, avgPnl: 0, difference: null },
];

describe("SessionFindings", () => {
	it("shows each session with enough trades, and names the others one time", () => {
		render(
			<SessionFindings scope={{ count: 60, avgPnl: 10 }} sessions={sessions} />,
		);

		expect(screen.getByRole("link", { name: "60 closed trades" })).toBeTruthy();
		expect(screen.getByText(/09:00 to 16:00 in Tokyo, /)).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "24 trades" }).getAttribute("href"),
		).toBe("/trades?status=CLOSED&session=ASIA");
		expect(screen.getByText("-$18.50 per trade")).toBeTruthy();
		expect(screen.getByText("+$15.00 per trade")).toBeTruthy();
		expect(
			screen.getByText("Fewer than 20 trades: London (3), Other (0)."),
		).toBeTruthy();
		expect(screen.queryByRole("link", { name: "0 trades" })).toBeNull();
		expect(
			screen.getAllByRole("button").map((button) => button.textContent),
		).toEqual([
			"Asia session: -$18.50 per trade against the scope avg (24 trades).",
			"New York session: +$15.00 per trade against the scope avg (33 trades).",
		]);
	});

	it("renders nothing when no session has enough trades", () => {
		const { container } = render(
			<SessionFindings
				scope={{ count: 3, avgPnl: 40 }}
				sessions={[sessions[1], sessions[3]]}
			/>,
		);
		expect(container.innerHTML).toBe("");
	});
});
