// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ResultFigures } from "@/components/home/result-figures";
import type { HomeSummary } from "@/hooks/use-home";
import { summarizeScope } from "@/lib/analytics";
import { closedTrade } from "./trade-fixtures";

const state = vi.hoisted(() => ({ group: undefined as object | undefined }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => state }));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({ timeZone: "UTC", dayEndsAt: 0 }),
}));

const closedOn = (day: string, netPnl: number) =>
	closedTrade(`${day}T08:00:00Z`, `${day}T09:00:00Z`, netPnl);
const depositOn = (day: string, amount: number) => ({
	occurredAt: new Date(`${day}T01:00:00Z`),
	amount,
});

const start = {
	trades: [closedOn("2025-01-02", -500)],
	cashFlows: [depositOn("2025-01-01", 1000)],
};
const twoFalls = {
	trades: [...start.trades, closedOn("2025-01-06", -600)],
	cashFlows: [...start.cashFlows, depositOn("2025-01-03", 99500)],
};

function showDrop(history: typeof start, drop: number) {
	const summary = summarizeScope(history, undefined) as HomeSummary;
	render(
		<ResultFigures
			summary={summary}
			trades={undefined}
			drop={drop}
			isInR={false}
			isWholeAccount={false}
		/>,
	);
	fireEvent.click(screen.getByText("Deepest drop"));
}

describe("Deepest drop on Home", () => {
	beforeEach(() => {
		state.group = undefined;
	});

	it("shows the largest percent and the days when it is another drop", () => {
		showDrop(twoFalls, 1100);

		expect(screen.getByText("-$1,100.00")).toBeTruthy();
		expect(screen.getByText(/at the end of each day/)).toBeTruthy();
		expect(screen.getByText("This drop: Jan 1 – Jan 6, 2025.")).toBeTruthy();
		expect(
			screen.getByText(
				"Another drop is the largest in percent: 50% of the balance at its peak, Jan 1 – Jan 2, 2025.",
			),
		).toBeTruthy();
	});

	it("shows one percent without days when it is the same drop", () => {
		showDrop(start, 500);

		expect(screen.getByText("50% of the balance at the peak.")).toBeTruthy();
		expect(screen.queryByText(/This drop/)).toBeNull();
	});

	it("shows no percent for all accounts", () => {
		state.group = {};
		showDrop(twoFalls, 1100);

		expect(screen.getByText(/all counted accounts together/)).toBeTruthy();
		expect(screen.queryByText(/largest in percent|at the peak/)).toBeNull();
	});
});
