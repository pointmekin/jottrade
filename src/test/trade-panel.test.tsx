// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TradePanel } from "@/components/journal/trade-panel";
import { journalSearchSchema } from "@/lib/journal-search";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import { getTradeById } from "@/server/getTrades";

const noteSaved = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ accounts: [{ id: 7, currency: "USD" }] }),
}));
vi.mock("@/hooks/use-trade-neighbours", () => ({
	useTradeNeighbours: () => ({
		data: { previousId: null, nextId: 2, position: 1, total: 60, page: 1 },
	}),
}));
vi.mock("@/hooks/use-broker", () => ({ useOpenPosition: () => ({}) }));
vi.mock("@/components/broker/open-position-summary", () => ({
	OpenPositionSummary: () => null,
}));
vi.mock("@/components/journal/trade-review-annotation", () => ({
	TradeReviewAnnotation: () => (
		<textarea aria-label="Your note" onBlur={noteSaved} />
	),
}));
vi.mock("@/server/getTrades", () => ({ getTradeById: vi.fn() }));
vi.mock("@/server/candleActions", () => ({
	getTradeCandles: () => new Promise(() => {}),
}));
vi.mock("@/server/chartPreferenceActions", () => ({}));
vi.mock("@/server/positionActions", () => ({}));
vi.mock("@/server/strategyActions", () => ({ getStrategies: async () => [] }));
vi.mock("@/server/tradeBinActions", () => ({}));
vi.mock("@/server/tradeActions", () => ({}));
vi.mock("@/server/tradeReviewActions", () => ({}));
vi.mock("@/server/tradeRiskActions", () => ({}));
vi.mock("@/server/riskRuleActions", () => ({}));

const listed = {
	id: 1,
	portfolioId: 7,
	symbol: "EURUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date(2026, 8, 1, 8, 0),
	exitDate: new Date(2026, 8, 1, 9, 30),
	entryPrice: "1.10",
	exitPrice: "1.12",
	quantity: "0.5",
	netPnl: "1000",
	returnPercent: "1.82",
	fees: "3",
	confidence: "HIGH",
} satisfies Trade;

function show(
	props: { listedTrade?: typeof listed } = { listedTrade: listed },
) {
	const onOpen = vi.fn();
	const onClose = vi.fn();
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<QueryClientProvider client={client}>
			<TradePanel
				tradeId={1}
				scopeId={7}
				search={journalSearchSchema.parse({})}
				onOpen={onOpen}
				onClose={onClose}
				{...props}
			/>
		</QueryClientProvider>,
	);
	return { onOpen, onClose };
}

afterEach(() => vi.clearAllMocks());

describe("the trade next to the list", () => {
	it("shows the listed trade at once, with six facts", () => {
		vi.mocked(getTradeById).mockReturnValue(new Promise(() => {}) as never);
		show();
		expect(screen.getByText("+$1,000.00")).toBeTruthy();
		expect(
			[...screen.getByLabelText("Trade facts").querySelectorAll("dt")].map(
				(term) => term.textContent,
			),
		).toEqual(["Strategy", "Size", "Entry", "Exit", "Held", "Risked"]);
	});

	it("opens the trade before its note loads", () => {
		vi.mocked(getTradeById).mockReturnValue(new Promise(() => {}) as never);
		show();
		expect(screen.getByRole("link", { name: "Open trade" })).toBeTruthy();
	});

	it("saves the note before it goes to another trade or closes", () => {
		vi.mocked(getTradeById).mockReturnValue(new Promise(() => {}) as never);
		const { onOpen, onClose } = show();
		onOpen.mockImplementation(() => expect(noteSaved).toHaveBeenCalledTimes(1));
		onClose.mockImplementation(() =>
			expect(noteSaved).toHaveBeenCalledTimes(2),
		);
		screen.getByLabelText("Your note").focus();
		fireEvent.click(screen.getByRole("button", { name: "Next trade" }));
		expect(onOpen).toHaveBeenCalledWith(2, 2);
		screen.getByLabelText("Your note").focus();
		fireEvent.keyDown(document.body, { key: "Escape" });
		expect(onClose).toHaveBeenCalledOnce();
	});

	it("leaves Escape to an open menu or dialog", () => {
		vi.mocked(getTradeById).mockReturnValue(new Promise(() => {}) as never);
		const { onClose } = show();
		const stop = (event: Event) => event.preventDefault();
		document.addEventListener("keydown", stop, true);
		fireEvent.keyDown(document.body, { key: "Escape" });
		document.removeEventListener("keydown", stop, true);
		expect(onClose).not.toHaveBeenCalled();
	});

	it("tells a failed read from a trade that is gone", async () => {
		vi.mocked(getTradeById).mockRejectedValueOnce(new Error("offline"));
		show({});
		expect((await screen.findByRole("alert")).textContent).toContain(
			"did not load",
		);
		vi.mocked(getTradeById).mockResolvedValue(null as never);
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(await screen.findByText(/was deleted/)).toBeTruthy();
	});
});
