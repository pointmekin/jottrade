// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TradeFacts } from "@/components/journal/trade-facts";
import { FILLS_SECTION_ID } from "@/lib/fills-section";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import { getPositionExecutions } from "@/server/positionActions";
import { updateTrade } from "@/server/tradeActions";

vi.mock("@tanstack/react-router", async () => ({
	Link: (await import("./router-mock")).Link,
	useBlocker: () => ({ status: "idle" }),
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ accounts: [{ id: 7, currency: "USD" }] }),
}));
vi.mock("@/server/positionActions", () => ({ getPositionExecutions: vi.fn() }));
vi.mock("@/server/strategyActions", () => ({ getStrategies: async () => [] }));
vi.mock("@/server/tradeBinActions", () => ({}));
vi.mock("@/server/tradeActions", () => ({
	deleteTrade: vi.fn(),
	updateTrade: vi.fn(),
}));

const closed: Trade = {
	id: 1,
	portfolioId: 7,
	editRevision: 4,
	symbol: "EURUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date(2026, 8, 1, 8, 0),
	exitDate: new Date(2026, 8, 1, 9, 30),
	entryPrice: "1.10",
	exitPrice: "1.12",
	quantity: "0.5",
	fees: "3",
	netPnl: "1000",
	returnPercent: "1.82",
	targetPrice: "1.12",
};

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

describe("the facts that come from fills", () => {
	const edit = (trade: Partial<Trade>, legs: { id: number }[] = []) => {
		vi.mocked(getPositionExecutions).mockResolvedValue({
			legs,
		} as unknown as Awaited<ReturnType<typeof getPositionExecutions>>);
		render(
			<QueryClientProvider client={new QueryClient()}>
				<TradeFacts
					trade={{ ...closed, ...trade }}
					accountReturn={{ percent: 2, balanceAtEntry: 10500 }}
					losingAdd={null}
					onDeleted={vi.fn()}
				/>
				<section id={FILLS_SECTION_ID} aria-label="Fills" tabIndex={-1} />
			</QueryClientProvider>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Edit facts" }));
	};
	const expectReadOnly = () => {
		const facts = screen.getByLabelText("Trade facts").textContent;
		expect(facts).toContain("Exit1.12000 USD");
		expect(facts).toContain("Size0.5 lots");
		expect(facts).toContain("Fees$3.00");
		for (const label of [/^Entry price/, /^Exit/, /^Size/, /^Fees/])
			expect(screen.queryByLabelText(label)).toBeNull();
		expect(screen.getByLabelText("Current target price")).toBeTruthy();
		expect(screen.getByLabelText("Management stop price")).toBeTruthy();
		expect(screen.getByLabelText("Confidence")).toBeTruthy();
	};
	beforeEach(() => {
		vi.stubGlobal("matchMedia", () => ({ matches: false }));
		HTMLElement.prototype.scrollIntoView = vi.fn();
	});

	it("show as text, and one action goes to the fills and keeps the typed values", () => {
		edit({ executionCount: 2 });
		expectReadOnly();
		expect(screen.getByText("These facts come from the fills.")).toBeTruthy();
		const target = screen.getByLabelText<HTMLInputElement>(
			"Current target price",
		);
		fireEvent.change(target, { target: { value: "1.15" } });
		fireEvent.click(screen.getByRole("button", { name: "Edit fills" }));
		const fills = screen.getByRole("region", { name: "Fills" });
		expect(document.activeElement).toBe(fills);
		expect(fills.scrollIntoView).toHaveBeenCalledOnce();
		expect(target.value).toBe("1.15");
	});

	it("are not in the save", async () => {
		vi.mocked(updateTrade).mockResolvedValue({ success: true });
		edit({ executionCount: 2 });
		fireEvent.change(screen.getByLabelText("Current target price"), {
			target: { value: "1.15" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
		await waitFor(() =>
			expect(updateTrade).toHaveBeenCalledWith({
				data: {
					id: 1,
					expectedRevision: 4,
					targetPrice: "1.15",
					managementStopPrice: "",
				},
			}),
		);
	});

	it.each([
		["exness_api", "Exness"],
		["binance_api", "Binance"],
		["csv:mt5", "MetaTrader 5"],
		["csv:ibkr", "Interactive Brokers"],
		["csv:1a2b3c4d", "your file"],
		[null, "your broker"],
	])("name the source %s as %s", (brokerSource, name) => {
		edit({ executionCount: 2, importHash: "hash", brokerSource });
		expectReadOnly();
		expect(
			screen.getByText(
				`These facts come from ${name}, so you cannot edit them.`,
			),
		).toBeTruthy();
		expect(screen.queryByRole("button", { name: /fills$/ })).toBeNull();
	});

	it("of a grouped position go to the place to ungroup it", async () => {
		edit({ executionCount: 4, brokerSource: "exness" }, [{ id: 8 }, { id: 9 }]);
		expectReadOnly();
		expect(
			await screen.findByText(
				"These facts come from Exness. You can ungroup the position in its fills.",
			),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Go to fills" }));
		expect(document.activeElement).toBe(
			screen.getByRole("region", { name: "Fills" }),
		);
	});

	it("of a row in a position link to the position", () => {
		edit({ groupedIntoId: 12, importHash: "hash", brokerSource: "exness" });
		expectReadOnly();
		expect(
			screen
				.getByRole("link", { name: "Go to the position" })
				.getAttribute("href"),
		).toBe("/trades/12");
	});

	it("of a row with its own fills promise no edit after an ungroup", () => {
		edit({
			groupedIntoId: 12,
			executionCount: 3,
			importHash: "hash",
			brokerSource: "csv:mt5",
		});
		expect(screen.getByText(/so you cannot edit them/)).toBeTruthy();
		expect(screen.queryByText(/Ungroup/)).toBeNull();
		expect(
			screen.getByRole("link", { name: "Go to the position" }),
		).toBeTruthy();
	});

	it("stay fields for a trade without fills", () => {
		edit({});
		expect(screen.getByLabelText<HTMLInputElement>("Fees").value).toBe("3");
		expect(screen.queryByText(/^These facts come from/)).toBeNull();
	});
});
