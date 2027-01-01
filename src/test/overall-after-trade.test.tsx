// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OverallAfterTrade } from "@/components/journal/overall-after-trade";
import type { HomeToday } from "@/lib/home-today";
import { type OverallFacts, TRAILING_NOTE } from "@/lib/prop-limits";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { TradeSide } from "@/lib/trade";
import { UTC_DAY } from "@/lib/trading-day";
import { getHomeToday } from "@/server/homeActions";
import { getOpenRisk } from "@/server/tradeRiskActions";

const PROP = 7;
const PLAIN = 8;
vi.mock("@/hooks/use-accounts", () => {
	const none = {
		startingBalance: null,
		overallLossLimit: null,
		profitTarget: null,
	};
	const accounts = [
		{ id: 7, ...none, startingBalance: "10000", overallLossLimit: "1000" },
		{ id: 8, ...none },
	];
	return { useAccounts: () => ({ accounts, activeAccount: accounts[1] }) };
});
vi.mock("@/server/homeActions", () => ({ getHomeToday: vi.fn() }));
vi.mock("@/server/tradeRiskActions", () => ({ getOpenRisk: vi.fn() }));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

const facts: OverallFacts = {
	startingBalance: 10_000,
	lossLimit: 1_000,
	profitTarget: null,
	result: -100,
	missingCount: 0,
	trail: null,
};
const answer = (overall: OverallFacts) =>
	vi.mocked(getHomeToday).mockResolvedValue({ overall } as HomeToday);

// One unit with a stop $50 away.
const values = {
	symbol: "XAUUSD",
	side: TradeSide.Long,
	entryDate: "2026-12-24T21:12",
	entryPrice: "4450",
	initialStopPrice: "4449.5",
	quantity: "1",
};
const renderFor = (portfolioId: number) =>
	render(
		<QueryClientProvider
			client={
				new QueryClient({ defaultOptions: { queries: { retry: false } } })
			}
		>
			<OverallAfterTrade
				values={values}
				currency="USD"
				portfolioId={portfolioId}
			/>
		</QueryClientProvider>,
	);

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it("shows the room after the trade, that it counts closed trades, and the disclaimer", async () => {
	answer(facts);
	vi.mocked(getOpenRisk).mockResolvedValue([]);
	renderFor(PROP);
	expect(
		await screen.findByText("$850.00 left overall if this trade stops out."),
	).toBeTruthy();
	expect(screen.getByRole("note").textContent).toBe(
		`It counts closed trades only, not open results. ${RULES_DISCLAIMER}`,
	);
	expect(vi.mocked(getHomeToday).mock.lastCall?.[0].data).toMatchObject({
		portfolioId: PROP,
	});
});

it("gives the lowest balance allowed of a limit that moves, and what a firm can do", async () => {
	answer({
		...facts,
		trail: {
			cap: null,
			days: [
				{ day: "2026-12-01", amount: 400 },
				{ day: "2026-12-02", amount: -500 },
			],
			today: "2026-12-24",
			clock: UTC_DAY,
		},
	});
	vi.mocked(getOpenRisk).mockResolvedValue([]);
	renderFor(PROP);
	expect(
		await screen.findByText("$450.00 left overall if this trade stops out."),
	).toBeTruthy();
	expect(
		screen.getByText(
			"The lowest balance allowed is $9,400.00, from your best day end on 1 Dec.",
		),
	).toBeTruthy();
	expect(screen.getByRole("note").textContent).toBe(
		`${TRAILING_NOTE} ${RULES_DISCLAIMER}`,
	);
});

it("shows nothing and asks for nothing for an account without limits", async () => {
	vi.mocked(getOpenRisk).mockResolvedValue([]);
	const { container } = renderFor(PLAIN);
	await waitFor(() => expect(getOpenRisk).toHaveBeenCalled());
	expect(container.innerHTML).toBe("");
	expect(getHomeToday).not.toHaveBeenCalled();
});

it("links to the account when a field is missing", async () => {
	answer({ ...facts, startingBalance: null });
	vi.mocked(getOpenRisk).mockResolvedValue([]);
	renderFor(PROP);
	await screen.findByText(/needs the starting balance of this account/);
	expect(
		screen.getByRole("link", { name: "Edit account" }).getAttribute("href"),
	).toBe("/settings/accounts");
	expect(screen.getByRole("note")).toBeTruthy();
});

it("says that it could not read the room, and reads it again", async () => {
	vi.mocked(getHomeToday).mockRejectedValueOnce(new Error("down"));
	vi.mocked(getOpenRisk).mockResolvedValue([]);
	renderFor(PROP);
	expect((await screen.findByRole("alert")).textContent).toContain(
		"Could not read your overall room.",
	);
	answer(facts);
	fireEvent.click(screen.getByRole("button", { name: "Retry" }));
	expect(await screen.findByText(/\$850\.00 left overall/)).toBeTruthy();
});
