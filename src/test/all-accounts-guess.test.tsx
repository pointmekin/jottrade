// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { SimilarTrades } from "@/components/journal/similar-trades";
import { FirstAccountDialog } from "@/components/onboarding/first-account-dialog";
import { TradeSide, TradeStatus } from "@/lib/trade";

const mocks = vi.hoisted(() => ({
	setActiveAccount: vi.fn(),
	setup: vi.fn(async () => ({ accountId: 2 })),
	getTrades: vi.fn(),
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		accounts: [
			{ id: 1, name: "Second", isDefault: false },
			{ id: 2, name: "Main", isDefault: true, currency: "USD" },
		],
		activeAccount: undefined,
		group: { currency: "USD", accounts: [] },
		setActiveAccount: mocks.setActiveAccount,
	}),
}));
vi.mock("@/server/onboardingActions", () => ({
	setupFirstAccount: mocks.setup,
}));
vi.mock("@/server/portfolioActions", () => ({
	getCurrencyUse: async () => ({
		currency: "USD",
		trades: 0,
		deposits: 0,
		otherEntries: 0,
		hasLimits: false,
		hasRuleAmounts: false,
		broker: null,
		brokerCurrency: null,
		calculatedTrades: 0,
	}),
}));
vi.mock("@/server/getTrades", () => ({ getTrades: mocks.getTrades }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({
		children,
		onClick,
	}: ComponentProps<"button"> & { children: ReactNode }) => (
		<button type="button" onClick={onClick}>
			{children}
		</button>
	),
}));

const show = (children: ReactNode) =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			{children}
		</QueryClientProvider>,
	);

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it("names the account that it sets up, and keeps all accounts", async () => {
	show(<FirstAccountDialog open onOpenChange={vi.fn()} />);
	expect(screen.getByDisplayValue("Main")).toBeTruthy();
	const form = screen.getByRole("dialog").querySelector("form");
	fireEvent.submit(form as HTMLFormElement);
	await waitFor(() =>
		expect(mocks.setup).toHaveBeenCalledWith({
			data: expect.objectContaining({ name: "Main", accountId: 2 }),
		}),
	);
	expect(mocks.setActiveAccount).not.toHaveBeenCalled();
});

it("opens similar trades in the account that they were counted in", async () => {
	const trade = {
		id: 7,
		portfolioId: 9,
		symbol: "XAUUSD",
		side: TradeSide.Long,
		status: TradeStatus.Closed,
		entryDate: new Date("2026-03-02T10:00:00Z"),
		exitDate: new Date("2026-03-02T11:00:00Z"),
		netPnl: "10",
		tags: [],
	};
	mocks.getTrades.mockResolvedValue({
		trades: [trade, { ...trade, id: 8 }],
		total: 2,
	});
	show(
		<SimilarTrades
			trade={trade as never as ComponentProps<typeof SimilarTrades>["trade"]}
		/>,
	);
	fireEvent.click(
		await screen.findByRole("button", { name: "See them in Trades" }),
	);
	expect(mocks.setActiveAccount).toHaveBeenCalledWith(9);
});
