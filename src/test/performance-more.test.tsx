// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PerformanceMore } from "@/components/insights/performance-more";
import { summarizeScope } from "@/lib/analytics";
import type { PerformanceInsights } from "@/server/getInsights";
import { setSearch } from "./router-mock";

vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => ({}) }));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({ timeZone: "UTC", dayEndsAt: 0 }),
}));
vi.mock("@/hooks/use-dashboard-analytics", () => ({
	useDashboardAnalytics: () => ({
		summary: { data: summarizeScope({ trades: [], cashFlows: [] }, undefined) },
		advanced: { isPending: true },
	}),
}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

it("says how many winners and losers the time held leaves out", () => {
	setSearch({ period: "all" });
	const data = {
		held: {
			winners: { hours: 2, withoutExit: 1 },
			losers: { hours: null, withoutExit: 1 },
		},
		streaks: { wins: 2, losses: 1 },
		best: [],
		worst: [],
		byEntryHour: [],
	} as unknown as PerformanceInsights;
	render(<PerformanceMore data={data} />);

	expect(screen.getByText("2 h")).toBeTruthy();
	expect(
		screen.getByText("Winners. Losers —. 2 trades have no exit time"),
	).toBeTruthy();
});
