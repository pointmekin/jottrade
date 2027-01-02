// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	RiskMetrics,
	type RiskMetricsData,
} from "@/components/dashboard/RiskMetrics";

const state = vi.hoisted(() => ({ group: undefined as object | undefined }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => state }));
vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({ timeZone: "UTC", dayEndsAt: 0 }),
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));

const insufficient: RiskMetricsData = {
	sharpe: { value: null, days: 4 },
	maxDrawdown: {
		dollars: 0,
		percent: 0,
		dollarDays: null,
		percentDays: null,
	},
	payoff: { ratio: null, avgWin: 150, avgLoss: null, wins: 3, losses: 0 },
	holdTime: { hours: null, withoutExit: 0 },
	closedTrades: 0,
};

const oneFall = { from: "2025-01-01", to: "2025-01-06" };
const twoFalls = {
	dollars: 1100,
	percent: 50,
	dollarDays: oneFall,
	percentDays: { from: "2025-01-01", to: "2025-01-02" },
};

afterEach(() => {
	state.group = undefined;
});

describe("RiskMetrics", () => {
	it("marks unavailable statistics as unavailable, not zero, with the reason", () => {
		render(<RiskMetrics metrics={insufficient} />);

		expect(screen.getAllByText("—")).toHaveLength(3);
		expect(screen.queryByText("0.00")).toBeNull();
		expect(screen.getByText("Needs 20 trading days, 4 so far")).toBeTruthy();
		expect(
			screen.getByText("Needs a win and a loss. So far 3 wins, 0 losses"),
		).toBeTruthy();
		expect(screen.getByText("No closed trades")).toBeTruthy();
	});

	it("compares the average win with the average loss, and does not call it risk to reward", () => {
		render(
			<RiskMetrics
				metrics={{
					...insufficient,
					payoff: { ratio: 1.5, avgWin: 150, avgLoss: 100, wins: 2, losses: 1 },
				}}
			/>,
		);

		expect(screen.getByText("+$150.00")).toBeTruthy();
		expect(screen.getByText("-$100.00")).toBeTruthy();
		expect(
			screen.getByText("The average win is 1.50 times the average loss"),
		).toBeTruthy();
		expect(screen.queryByText(/risk\/reward/i)).toBeNull();
	});

	it("shows the sample size behind a Sharpe ratio", () => {
		render(
			<RiskMetrics
				metrics={{
					...insufficient,
					sharpe: { value: 1.234, days: 42 },
					maxDrawdown: {
						dollars: 300,
						percent: 2.5,
						dollarDays: oneFall,
						percentDays: oneFall,
					},
				}}
			/>,
		);

		expect(screen.getByText("1.23")).toBeTruthy();
		expect(
			screen.getByText("Return against its ups and downs, 42 trading days"),
		).toBeTruthy();
		expect(screen.getByText("2.5% from peak")).toBeTruthy();
	});

	it("shows the days of each fall when the largest in percent is another one", () => {
		render(
			<RiskMetrics metrics={{ ...insufficient, maxDrawdown: twoFalls }} />,
		);

		expect(screen.getByText("-$1,100")).toBeTruthy();
		expect(
			screen.getByText(
				"Jan 1 – Jan 6, 2025. Largest in percent: 50.0% from peak, Jan 1 – Jan 2, 2025",
			),
		).toBeTruthy();
	});

	it("shows no percent and no Sharpe ratio for all accounts", () => {
		state.group = {};
		render(
			<RiskMetrics
				metrics={{
					...insufficient,
					sharpe: { value: null, days: 0 },
					maxDrawdown: { ...twoFalls, percent: null, percentDays: null },
				}}
			/>,
		);

		expect(screen.getByText("The accounts together")).toBeTruthy();
		expect(screen.getByText("Choose one account to see it")).toBeTruthy();
		expect(screen.queryByText(/%/)).toBeNull();
	});

	it("says how many trades the average time held leaves out", () => {
		const { rerender } = render(
			<RiskMetrics
				metrics={{
					...insufficient,
					closedTrades: 2,
					holdTime: { hours: 10, withoutExit: 1 },
				}}
			/>,
		);
		expect(screen.getByText("10h")).toBeTruthy();
		expect(
			screen.getByText("Entry to exit, 1 trade. 1 trade has no exit time"),
		).toBeTruthy();

		rerender(
			<RiskMetrics
				metrics={{
					...insufficient,
					closedTrades: 2,
					holdTime: { hours: null, withoutExit: 2 },
				}}
			/>,
		);
		expect(screen.getByText("2 trades have no exit time")).toBeTruthy();
	});
});
