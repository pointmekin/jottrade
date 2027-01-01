// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SessionFindings } from "@/components/dashboard/session-findings";
import { type FormatMoney, formatMoney } from "@/lib/currency";
import { INSIGHT_FOOTER } from "@/lib/insights";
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
	it("shows the windows, the differences, the trade links and the footer", () => {
		render(
			<SessionFindings scope={{ count: 60, avgPnl: 10 }} sessions={sessions} />,
		);

		expect(screen.getByRole("link", { name: "60 closed trades" })).toBeTruthy();
		expect(screen.getByText(/09:00 to 16:00 in Tokyo ·/)).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "24 trades" }).getAttribute("href"),
		).toBe("/trades?status=CLOSED&session=ASIA");
		expect(screen.getByText(/All other times · 0 trades/)).toBeTruthy();
		expect(screen.getByText("-$18.50 per trade")).toBeTruthy();
		expect(screen.getByText("+$15.00 per trade")).toBeTruthy();
		expect(screen.getByText("Not enough trades (3 of 20)")).toBeTruthy();
		expect(screen.getByText("Not enough trades (0 of 20)")).toBeTruthy();
		expect(screen.queryByRole("link", { name: "0 trades" })).toBeNull();
		expect(
			screen.getAllByRole("button").map((button) => button.textContent),
		).toEqual([
			"Asia session: -$18.50 per trade against the scope avg (24 trades).",
			"New York session: +$15.00 per trade against the scope avg (33 trades).",
		]);
		expect(screen.getByText(INSIGHT_FOOTER)).toBeTruthy();
	});

	it("renders nothing with no closed trades", () => {
		const { container } = render(
			<SessionFindings scope={{ count: 0, avgPnl: 0 }} sessions={sessions} />,
		);
		expect(container.innerHTML).toBe("");
	});
});
