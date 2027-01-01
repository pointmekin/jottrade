// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPreview } from "@/components/command-palette/command-preview";
import { TradeEntryForm } from "@/components/journal/TradeEntryForm";
import { SavedSymbolsSettings } from "@/components/settings/saved-symbols-settings";
import type { SavedSymbol } from "@/lib/contract";
import { InstrumentKind, QuantityUnit } from "@/lib/instruments";
import { tradeDraftKey } from "@/lib/trade-draft";
import {
	deleteSavedSymbol,
	getSavedSymbols,
	saveSymbol,
} from "@/server/savedSymbolActions";
import { createTrade } from "@/server/tradeActions";
import { withUse } from "./accounts-mock";

const state = vi.hoisted(() => ({
	accounts: [{ id: 7, name: "USD account", currency: "USD" }],
	activeAccount: { id: 7, name: "USD account", currency: "USD" },
}));
vi.mock("@/server/tradeTemplateActions", () => ({
	getTradeTemplates: async () => [],
}));
vi.mock("@/server/tagActions", () => ({ getTags: async () => [] }));
vi.mock("@/server/savedSymbolActions", () => ({
	getSavedSymbols: vi.fn(),
	saveSymbol: vi.fn(),
	deleteSavedSymbol: vi.fn(),
}));
vi.mock("@/server/homeActions", () => ({ getHomeToday: vi.fn() }));
vi.mock("@/server/cashFlowActions", () => ({ addCashFlow: vi.fn() }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => withUse(state) }));
vi.mock("@/hooks/use-account-entries", () => ({}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/server/tradeActions", () => ({ createTrade: vi.fn() }));
vi.mock("@/server/riskRuleActions", () => ({
	getRuleContext: async () => ({ version: null }),
}));
vi.mock("@/server/strategyActions", () => ({ getStrategies: async () => [] }));
vi.mock("@/server/tradeRiskActions", () => ({ getOpenRisk: async () => [] }));
vi.mock("@/server/getAnalytics", () => ({
	getAnalytics: async () => ({ stats: { totalBalance: 10000 } }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));

const aapl: SavedSymbol = {
	id: 3,
	symbol: "AAPL",
	market: InstrumentKind.Stock,
	sizeUnit: QuantityUnit.Shares,
	pointValue: "1",
	tickSize: "0.01",
	quoteCurrency: "USD",
};
const es: SavedSymbol = {
	...aapl,
	id: 4,
	symbol: "ES",
	market: InstrumentKind.Cfd,
	sizeUnit: QuantityUnit.Lots,
	pointValue: "10",
};
let stored: SavedSymbol[] = [];

function setup(child: ReactNode) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>{child}</QueryClientProvider>,
	);
}
const input = (label: string) =>
	screen.getByLabelText(label) as HTMLInputElement;
const fill = (label: string, value: string) =>
	fireEvent.change(input(label), { target: { value } });
const sentTrade = () => vi.mocked(createTrade).mock.calls[0][0].data;

beforeEach(() => {
	localStorage.clear();
	stored = [];
	vi.mocked(getSavedSymbols).mockImplementation(async () => stored);
	vi.mocked(saveSymbol).mockImplementation(async ({ data }) => {
		const saved = { id: 9, ...data, tickSize: data.tickSize || null };
		stored = [...stored.filter((item) => item.symbol !== saved.symbol), saved];
		return saved;
	});
	vi.mocked(deleteSavedSymbol).mockImplementation(async ({ data }) => {
		stored = stored.filter((item) => item.id !== data.id);
		return { success: true };
	});
	vi.mocked(createTrade).mockResolvedValue({
		success: true,
		id: 1,
		duplicate: false,
		ruleCheck: null,
	});
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("a saved symbol in Log trade", () => {
	it("is offered after the contract, and the next trade needs no contract fact", async () => {
		const first = setup(<TradeEntryForm />);
		fill("Symbol", "AAPL");
		expect(screen.queryByRole("button", { name: /next AAPL/ })).toBeNull();
		fill("Market", InstrumentKind.Stock);
		expect(input("Size, shares")).toBeTruthy();
		fill("Quote currency", "usd");
		fireEvent.click(
			await screen.findByRole("button", {
				name: "Use this for your next AAPL trades",
			}),
		);
		await screen.findByText("Your saved symbol");
		expect(createTrade).not.toHaveBeenCalled();
		first.unmount();
		localStorage.clear();

		setup(<TradeEntryForm />);
		fill("Symbol", "aapl");
		await screen.findByText("Your saved symbol");
		fill("Entry", "100");
		fill("Size, shares", "2");
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		expect(sentTrade()).toMatchObject({
			symbol: "AAPL",
			market: InstrumentKind.Stock,
			sizeUnit: QuantityUnit.Shares,
			pointValue: "1",
			confirmedUnitQuoteCurrency: "USD",
		});
	});

	it("comes before the built-in list, also when it loads after the symbol", async () => {
		stored = [es];
		setup(<TradeEntryForm />);
		fill("Symbol", "ES");
		expect(input("Value of one point").value).toBe("50");
		await screen.findByText("Your saved symbol");
		expect(input("Value of one point").value).toBe("10");
		expect(input("Size, lots")).toBeTruthy();
	});

	it("stays the same when one trade uses another value", async () => {
		stored = [es];
		setup(<TradeEntryForm />);
		fill("Symbol", "ES");
		await screen.findByText("Your saved symbol");
		fill("Value of one point", "25");
		await screen.findByText("Only for this trade");
		expect(
			screen.getByRole("button", {
				name: "Change the saved symbol ES to this",
			}),
		).toBeTruthy();
		fill("Entry", "6800");
		fill("Size, lots", "2");
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		expect(sentTrade().pointValue).toBe("25");
		expect(saveSymbol).not.toHaveBeenCalled();
	});

	it("does not replace the contract of a restored draft", async () => {
		stored = [es];
		localStorage.setItem(
			tradeDraftKey("u1", 7),
			JSON.stringify({
				v: 1,
				draftId: "7b0f8a52-61f3-4c1e-9c51-1f6f0f4c2b10",
				savedAt: new Date().toISOString(),
				values: {
					symbol: "ES",
					market: InstrumentKind.Future,
					sizeUnit: QuantityUnit.Contracts,
					pointValue: "50",
					tickSize: "0.25",
					confirmedUnitQuoteCurrency: "USD",
				},
			}),
		);
		setup(<TradeEntryForm />);
		await screen.findByRole("button", {
			name: "Change the saved symbol ES to this",
		});
		expect(input("Value of one point").value).toBe("50");
		expect(input("Size, contracts")).toBeTruthy();
	});

	it("fills the next symbol after the draft is discarded", async () => {
		setup(<TradeEntryForm />);
		fill("Symbol", "ES");
		fireEvent.click(
			await screen.findByRole("button", { name: "Discard draft" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Discard" }));
		expect(input("Symbol").value).toBe("");
		fill("Symbol", "NQ");
		expect(input("Value of one point").value).toBe("20");
	});

	it("hints at a price between two ticks and still saves", async () => {
		setup(<TradeEntryForm />);
		fill("Symbol", "ES");
		fill("Entry", "6800.10");
		fill("Size, contracts", "1");
		await screen.findByText("ES moves in steps of 0.25. Check the entry.");
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		expect(sentTrade().entryPrice).toBe("6800.10");
	});

	it("says that the saved symbols did not load", async () => {
		vi.mocked(getSavedSymbols).mockRejectedValue(new Error("offline"));
		setup(<TradeEntryForm />);
		fill("Symbol", "ES");
		expect(
			await screen.findByText(
				"Your saved symbols did not load, so check the contract.",
			),
		).toBeTruthy();
	});

	it("keeps the form when the symbol is not saved", async () => {
		vi.mocked(saveSymbol).mockRejectedValue(new Error("No connection."));
		setup(<TradeEntryForm />);
		fill("Symbol", "AAPL");
		fill("Quote currency", "USD");
		fireEvent.click(await screen.findByRole("button", { name: /next AAPL/ }));
		await screen.findByText("The symbol was not saved. No connection.");
		expect(input("Quote currency").value).toBe("USD");
	});
});

describe("a saved symbol in Find or ask", () => {
	it("fills the same values in the form of a typed trade", async () => {
		stored = [aapl];
		setup(
			<CommandPreview
				intent={{
					type: "trade",
					params: {
						symbol: "AAPL",
						side: "LONG",
						entryPrice: "100.005",
						quantity: "2",
					},
				}}
				onBack={vi.fn()}
				onSuccess={vi.fn()}
			/>,
		);
		await screen.findByText("Your saved symbol");
		expect(input("Quantity (shares)").value).toBe("2");
		screen.getByText("AAPL moves in steps of 0.01. Check the entry.");
		fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		expect(sentTrade()).toMatchObject({
			market: InstrumentKind.Stock,
			sizeUnit: QuantityUnit.Shares,
			tickSize: "0.01",
			confirmedUnitQuoteCurrency: "USD",
		});
	});
});

describe("Settings, Saved symbols", () => {
	it("changes one symbol after its errors are corrected", async () => {
		stored = [aapl, es];
		setup(<SavedSymbolsSettings />);
		fireEvent.click(await screen.findByRole("button", { name: "Change ES" }));
		const form = screen.getByRole("form", { name: "Change ES" });
		fill("Value of one point", "0");
		fireEvent.click(within(form).getByRole("button", { name: "Save symbol" }));
		expect(
			await within(form).findByText("Enter a positive decimal number."),
		).toBeTruthy();
		expect(saveSymbol).not.toHaveBeenCalled();
		fill("Value of one point", "20");
		fireEvent.click(within(form).getByRole("button", { name: "Save symbol" }));
		await screen.findByText(/^CFD, 20 USD a point, in lots/);
		expect(screen.queryByRole("form")).toBeNull();
	});

	it("removes one symbol after a question", async () => {
		stored = [aapl];
		setup(<SavedSymbolsSettings />);
		fireEvent.click(await screen.findByRole("button", { name: "Remove AAPL" }));
		fireEvent.click(
			await screen.findByRole("button", { name: "Remove symbol" }),
		);
		await screen.findByText(/^No saved symbols yet\./);
		expect(deleteSavedSymbol).toHaveBeenCalledWith({ data: { id: 3 } });
	});

	it("shows a failed load with a retry", async () => {
		vi.mocked(getSavedSymbols).mockRejectedValueOnce(new Error("offline"));
		stored = [aapl];
		setup(<SavedSymbolsSettings />);
		fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
		expect(await screen.findByText("AAPL")).toBeTruthy();
	});
});
