// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StrategyPerformance } from "@/components/strategies/StrategyPerformance";
import { summarizeAdherence } from "@/lib/group-summary";
import { spreadOfR } from "@/lib/insight-groups";
import { PlaybookCriterionKind } from "@/lib/playbook";
import { PlanAdherence } from "@/lib/playbook-check";
import { conditionResults } from "@/lib/strategy-conditions";
import { TradeSide } from "@/lib/trade";
import {
	getStrategyPerformance,
	type StrategyPerformanceResult,
} from "@/server/strategyActions";
import { setSearch } from "./router-mock";
import { counted } from "./trade-fixtures";

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		accounts: [],
		activeAccount: { id: 7, name: "Exness Pro", currency: "EUR" },
		scopeId: 7,
	}),
}));
vi.mock("@/server/strategyActions", () => ({
	getStrategyPerformance: vi.fn(),
}));
vi.mock("@/server/getInsights", () => ({}));
vi.mock("@/server/riskRuleActions", () => ({}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

const mockPerformance = vi.mocked(getStrategyPerformance);

const unchecked = (pnls: number[]) =>
	summarizeAdherence(
		pnls.map((netPnl) => ({
			...counted(netPnl),
			adherence: PlanAdherence.Unchecked,
		})),
	);

function renderWith(
	groups: ReturnType<typeof summarizeAdherence>,
	patch: Partial<StrategyPerformanceResult> = {},
) {
	mockPerformance.mockResolvedValue({
		...groups,
		avgR: null,
		conditions: [],
		latest: [],
		spread: spreadOfR([]),
		bySymbol: [],
		...patch,
	});
	render(
		<QueryClientProvider client={new QueryClient()}>
			<StrategyPerformance strategyId={3} />
		</QueryClientProvider>,
	);
}

const openMore = async () =>
	fireEvent.click(
		await screen.findByRole("button", {
			name: "Plan adherence, spread and symbols",
		}),
	);

describe("StrategyPerformance", () => {
	beforeEach(() => {
		mockPerformance.mockReset();
		setSearch({ period: "all", symbol: "AAPL" });
	});

	it("asks for the strategy in the period and the filters of the page", async () => {
		renderWith(unchecked(Array(60).fill(10)));

		expect(await screen.findByText("60")).toBeTruthy();
		const [{ data }] = mockPerformance.mock.calls[0];
		expect(data).toMatchObject({
			portfolioId: 7,
			strategyId: 3,
			symbol: "AAPL",
		});
		expect(data.dateFrom).toBeUndefined();
	});

	it("formats money in the account currency", async () => {
		renderWith(unchecked([120, -20, 0]), { avgR: 0.4 });

		expect(await screen.findByText("+€100.00")).toBeTruthy();
		expect(
			screen.getByText("1 win, 1 loss, 1 breakeven. Few trades"),
		).toBeTruthy();
		expect(screen.getByText("50.0%")).toBeTruthy();
		expect(screen.getByText("Average +0.40R")).toBeTruthy();
	});

	it("shows an unavailable win rate, not zero, when every trade is breakeven", async () => {
		renderWith(unchecked([0, 0]));

		expect((await screen.findAllByText("—")).length).toBeGreaterThan(0);
		expect(screen.getByText("No win or loss yet")).toBeTruthy();
	});

	it("shows an explicit empty state without closed trades", async () => {
		renderWith(unchecked([]));

		expect(
			await screen.findByText(
				"No closed trades use this strategy in these days and filters.",
			),
		).toBeTruthy();
		expect(screen.queryByRole("link")).toBeNull();
	});

	it("compares the trades that met a condition with the ones that missed it", async () => {
		const criterion = {
			id: "a",
			kind: PlaybookCriterionKind.Entry,
			text: "Trend is up",
			required: true,
		};
		renderWith(unchecked([40, -10]), {
			conditions: conditionResults([criterion], 3, []),
		});

		const row = await screen.findByRole("row", { name: /^Trend is up/ });
		expect(within(row).getAllByText("—")).toHaveLength(4);
		expect(
			screen.getByText(/^Check the conditions when you review/),
		).toBeTruthy();
	});

	it("lists the latest trades and opens all of them with the same filters", async () => {
		renderWith(unchecked([40, -10]), {
			latest: [
				{
					id: 9,
					portfolioId: 1,
					symbol: "AAPL",
					side: TradeSide.Long,
					closedAt: new Date("2026-03-02T10:00:00Z"),
					netPnl: 40,
					r: 1,
					notes: "Clean entry",
				},
			],
		});

		expect(await screen.findByText("Clean entry")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "All 2 trades" }).getAttribute("href"),
		).toBe("/trades?symbol=AAPL&period=all&status=CLOSED&setupId=3");
	});

	it("compares what you marked, with the sample size and a link to the same trades", async () => {
		const rows = [
			{ ...counted(30), adherence: PlanAdherence.Followed },
			{ ...counted(-10), adherence: PlanAdherence.Followed },
			{ ...counted(5), adherence: PlanAdherence.Unchecked },
		];
		renderWith(summarizeAdherence(rows));
		await openMore();

		const table = await screen.findByRole("region", { name: "Plan adherence" });
		expect(within(table).getByText(/You marked/)).toBeTruthy();
		const followed = within(table).getByRole("listitem", {
			name: "Followed",
		});
		expect(within(followed).getByText("n = 2. Few trades")).toBeTruthy();
		expect(within(followed).getByText("+€20.00")).toBeTruthy();
		expect(
			within(followed)
				.getByRole("link", { name: "Open 2 trades" })
				.getAttribute("href"),
		).toBe(
			"/trades?symbol=AAPL&period=all&status=CLOSED&setupId=3&adherence=followed",
		);
		const broken = within(table).getByRole("listitem", { name: "Broke" });
		expect(within(broken).getByText("No trades")).toBeTruthy();
		expect(within(broken).queryByRole("link")).toBeNull();
		expect(
			within(table).getByRole("link", { name: "Open 1 trade" }),
		).toBeTruthy();
	});

	it("asks for a check in review when no trade is checked", async () => {
		renderWith(unchecked([5]));
		await openMore();

		expect(
			await screen.findByText(
				"Check trades in review to compare followed and broken trades.",
			),
		).toBeTruthy();
	});
});
