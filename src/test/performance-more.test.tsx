// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PerformanceMore } from "@/components/insights/performance-more";
import { type OutcomeRecord, summarizeScope } from "@/lib/analytics";
import type { PerformanceInsights } from "@/server/getInsights";
import { setSearch } from "./router-mock";
import { closedTrade } from "./trade-fixtures";

const shown = vi.hoisted(() => ({
	trades: [] as OutcomeRecord[],
	account: {
		currency: "USD",
		breakevenWithin: null as string | null,
		breakevenUnit: "AMOUNT",
	},
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ activeAccount: shown.account }),
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({ timeZone: "UTC", dayEndsAt: 0 }),
}));
vi.mock("@/hooks/use-dashboard-analytics", () => ({
	useDashboardAnalytics: () => ({
		summary: {
			data: summarizeScope({ trades: shown.trades, cashFlows: [] }, undefined),
		},
		advanced: { isPending: true },
	}),
}));
vi.mock("@/hooks/use-insights", () => ({}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

const data = {
	held: {
		winners: { hours: 2, withoutExit: 1 },
		losers: { hours: null, withoutExit: 1 },
	},
	streaks: { wins: 2, losses: 1 },
	best: [],
	worst: [],
	byStrategy: [],
	months: [],
} as unknown as PerformanceInsights;

afterEach(cleanup);

it("says how many winners and losers the time held leaves out", () => {
	setSearch({ period: "all" });
	render(<PerformanceMore data={data} />);

	expect(screen.getByText("2 h")).toBeTruthy();
	expect(
		screen.getByText("Winners. Losers —. 2 trades have no exit time"),
	).toBeTruthy();
});

it("says the win rate that the average win and loss need, and no more without a loss", () => {
	setSearch({ period: "all" });
	const day = "2026-03-02T10:00:00Z";
	shown.trades = [closedTrade(day, day, 300)];
	const { unmount } = render(<PerformanceMore data={data} />);
	expect(screen.queryByText(/You need/)).toBeNull();
	unmount();

	shown.trades = [closedTrade(day, day, 300), closedTrade(day, day, -100)];
	render(<PerformanceMore data={data} />);
	expect(
		screen.getByText("You need 25% at your average win and loss. Few trades."),
	).toBeTruthy();
});

it("shows net P&L only when broker adjustments make it differ from the trades", () => {
	setSearch({ period: "all" });
	const day = "2026-03-02T10:00:00Z";
	shown.trades = [closedTrade(day, day, 300)];
	const byStrategy = [{ totalPnl: 300 }] as PerformanceInsights["byStrategy"];
	const { unmount } = render(
		<PerformanceMore data={{ ...data, byStrategy }} />,
	);
	expect(screen.queryByText("Net P&L")).toBeNull();
	unmount();

	render(<PerformanceMore data={data} />);
	expect(screen.getByText("Net P&L")).toBeTruthy();
	expect(screen.getByText("+$300.00").className).toBe("text-success");
});

it("says what the breakeven range does only while it is on", () => {
	setSearch({ period: "all" });
	const { unmount } = render(<PerformanceMore data={data} />);
	expect(screen.queryByText(/counts as breakeven/)).toBeNull();
	unmount();

	shown.account = { ...shown.account, breakevenWithin: "5" };
	render(<PerformanceMore data={data} />);
	expect(
		screen.getByText(
			"A result within $5.00 before fees counts as breakeven. Net P&L, the average trade and the profit factor still count its fees.",
		),
	).toBeTruthy();
});
