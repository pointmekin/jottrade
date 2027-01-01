// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPreview } from "@/components/command-palette/command-preview";
import { TradeEntryForm } from "@/components/journal/TradeEntryForm";
import { TradeOverviewForm } from "@/components/journal/trade-overview-form";
import { TradeRiskCorrectionForm } from "@/components/journal/trade-risk-correction-form";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import { CloseError } from "@/lib/trade-close";
import { createTrade, updateTrade } from "@/server/tradeActions";
import { correctTradeInitialRisk } from "@/server/tradeRiskActions";
import { withUse } from "./accounts-mock";

const state = vi.hoisted(() => {
	const account = { id: 7, name: "USD account", currency: "USD" };
	return { accounts: [account], activeAccount: account };
});
vi.mock("@/server/tradeTemplateActions", () => ({
	getTradeTemplates: async () => [],
}));
vi.mock("@/server/tagActions", () => ({ getTags: async () => [] }));
vi.mock("@/server/savedSymbolActions", () => ({
	getSavedSymbols: async () => [],
}));
vi.mock("@/server/homeActions", () => ({ getHomeToday: vi.fn() }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => withUse(state) }));
vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({ timeZone: "Asia/Bangkok" }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/server/tradeActions", () => ({
	createTrade: vi.fn(),
	updateTrade: vi.fn(),
}));
vi.mock("@/server/tradeRiskActions", () => ({
	correctTradeInitialRisk: vi.fn(),
	getOpenRisk: async () => [],
}));
vi.mock("@/server/strategyActions", () => ({ getStrategies: async () => [] }));
vi.mock("@/server/riskRuleActions", () => ({
	getRuleContext: async () => ({ version: null }),
}));
vi.mock("@/server/getAnalytics", () => ({
	getAnalytics: async () => ({ stats: { totalBalance: 10000 } }),
}));
vi.mock("@/server/cashFlowActions", () => ({ addCashFlow: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
	useBlocker: () => ({ status: "idle" }),
	Link: () => null,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));

function show(child: ReactNode) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	render(<QueryClientProvider client={client}>{child}</QueryClientProvider>);
}
const input = (label: string | RegExp) =>
	screen.getByLabelText(label) as HTMLInputElement;
const fill = (label: string | RegExp, value: string) =>
	fireEvent.change(input(label), { target: { value } });
const press = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));
const errorOf = (label: string | RegExp) => {
	const ids = input(label).getAttribute("aria-describedby")?.split(" ") ?? [];
	return ids.map((id) => document.getElementById(id)?.textContent).join("");
};

beforeEach(() => {
	localStorage.clear();
	vi.mocked(createTrade).mockResolvedValue({
		success: true,
		id: 1,
		duplicate: false,
		ruleCheck: null,
	});
	vi.mocked(updateTrade).mockResolvedValue({ success: true });
	vi.mocked(correctTradeInitialRisk).mockResolvedValue({ success: true });
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("Log trade", () => {
	function start() {
		show(
			<TradeEntryForm
				initialDraft={{ portfolioId: 7, entryDate: "2026-10-01T10:00" }}
			/>,
		);
		fill("Symbol", "AAPL");
		fill("Entry", "100");
		fill("Size, units", "2");
		fireEvent.click(screen.getByRole("radio", { name: "Closed" }));
	}
	const closedAt = () =>
		screen.getByLabelText("Closed", {
			selector: "input[type=datetime-local]",
		}) as HTMLInputElement;

	it("asks for the exit time and for the exit price at their fields", async () => {
		start();
		press("Log trade");
		await screen.findByText(CloseError.Price);
		screen.getByText(CloseError.Time);
		fill("Exit", "110");
		await waitFor(() =>
			expect(screen.queryByText(CloseError.Price)).toBeNull(),
		);
		press("Log trade");
		await waitFor(() => expect(document.activeElement).toBe(closedAt()));
		screen.getByText(CloseError.Time);
		expect(createTrade).not.toHaveBeenCalled();
	});

	it("keeps the values when the exit is before the entry, and a new entry time clears the error", async () => {
		start();
		fill("Exit", "110");
		fireEvent.change(closedAt(), { target: { value: "2026-10-01T09:00" } });
		press("Log trade");
		await screen.findByText(CloseError.ExitBeforeEntry);
		expect(closedAt().value).toBe("2026-10-01T09:00");
		expect(input("Exit").value).toBe("110");
		expect(input("Symbol").value).toBe("AAPL");
		fill("Opened", "2026-10-01T08:00");
		await waitFor(() =>
			expect(screen.queryByText(CloseError.ExitBeforeEntry)).toBeNull(),
		);
		press("Log trade");
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
	});
});

const closed: Trade = {
	id: 2,
	portfolioId: 7,
	editRevision: 4,
	symbol: "AAPL",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date("2026-10-01T10:00:00Z"),
	exitDate: new Date("2026-10-01T12:00:00Z"),
	entryPrice: "100",
	exitPrice: "110",
	quantity: "2",
	netPnl: "20.00",
	returnPercent: "10",
};
const open: Trade = {
	...closed,
	status: TradeStatus.Open,
	exitDate: null,
	exitPrice: null,
	netPnl: null,
};
const EXIT_DATE = /^Exit date/;

describe("Edit facts", () => {
	const edit = (trade: Trade) =>
		show(<TradeOverviewForm trade={trade} onClose={vi.fn()} />);

	it("compares the exit on the clock of the account with the saved entry", async () => {
		edit(closed);
		// 16:59 in Bangkok is 09:59 UTC, one minute before the entry.
		fill(EXIT_DATE, "2026-10-01T16:59");
		press("Save changes");
		await waitFor(() =>
			expect(errorOf(EXIT_DATE)).toBe(CloseError.ExitBeforeEntry),
		);
		expect(input(EXIT_DATE).value).toBe("2026-10-01T16:59");
		expect(updateTrade).not.toHaveBeenCalled();
		fill(EXIT_DATE, "2026-10-01T17:00");
		press("Save changes");
		await waitFor(() => expect(updateTrade).toHaveBeenCalledOnce());
		expect(vi.mocked(updateTrade).mock.calls[0][0].data.exitDate).toBe(
			"2026-10-01T10:00:00.000Z",
		);
	});

	it("asks for the missing half of a new close", async () => {
		edit(open);
		fill("Exit price", "110");
		press("Save changes");
		await waitFor(() => expect(errorOf(EXIT_DATE)).toBe(CloseError.Time));
		fill("Exit price", "");
		fill(EXIT_DATE, "2026-10-01T19:00");
		press("Save changes");
		await waitFor(() => expect(errorOf("Exit price")).toBe(CloseError.Price));
		expect(updateTrade).not.toHaveBeenCalled();
	});

	it("saves other facts of a closed trade with no exit time", async () => {
		edit({ ...closed, exitDate: null });
		fill("Fees", "1");
		press("Save changes");
		await waitFor(() => expect(updateTrade).toHaveBeenCalledOnce());
	});

	it("does not drop a cleared exit time without a word", async () => {
		edit(closed);
		fill(EXIT_DATE, "");
		press("Save changes");
		await waitFor(() => expect(errorOf(EXIT_DATE)).toBe(CloseError.TimeKept));
		expect(updateTrade).not.toHaveBeenCalled();
	});
});

it("a correction shows at the entry date that the trade closed before it", async () => {
	show(<TradeRiskCorrectionForm trade={closed} onClose={vi.fn()} />);
	fill("Entry date", "2027-01-01T10:00");
	fill("Correction reason", "Wrong day");
	fireEvent.click(screen.getByRole("checkbox"));
	press("Confirm original-plan correction");
	await screen.findByText(CloseError.EntryAfterExit);
	expect(input("Entry date").value).toBe("2027-01-01T10:00");
	expect(correctTradeInitialRisk).not.toHaveBeenCalled();
});

it("a correction does not offer a change of the entry that the fills decide", () => {
	show(
		<TradeRiskCorrectionForm
			trade={{ ...closed, executionCount: 2 }}
			onClose={vi.fn()}
		/>,
	);
	expect(input("Correction reason")).toBeTruthy();
	expect(screen.queryByRole("checkbox")).toBeNull();
});

describe("Find or ask", () => {
	function start(quantity = "2") {
		show(
			<CommandPreview
				intent={{
					type: "trade",
					params: {
						symbol: "EURUSD",
						side: TradeSide.Long,
						entryPrice: "1.1",
						quantity,
					},
				}}
				onBack={vi.fn()}
				onSuccess={vi.fn()}
			/>,
		);
	}

	it("opens the fold at the field that needs a correction, and keeps the values", async () => {
		start();
		fill("Exit price", "1.2");
		const fold = input("Exit date").closest("details") as HTMLDetailsElement;
		fold.open = false;
		press("Confirm and save");
		expect(errorOf("Exit date")).toBe(CloseError.Time);
		expect(fold.open).toBe(true);
		expect(document.activeElement).toBe(input("Exit date"));
		fill("Entry date", "2026-10-01T10:00");
		fill("Exit date", "2026-10-01T09:00");
		press("Confirm and save");
		expect(errorOf("Exit date")).toBe(CloseError.ExitBeforeEntry);
		expect(input("Exit price").value).toBe("1.2");
		expect(createTrade).not.toHaveBeenCalled();
		fill("Exit date", "2026-10-01T10:00");
		expect(input("Exit date").getAttribute("aria-invalid")).toBe("false");
		press("Confirm and save");
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
	});

	it("does not close a trade on an exit time alone", () => {
		start();
		fill("Exit date", "2027-01-01T10:00");
		press("Confirm and save");
		expect(errorOf("Exit price")).toBe(CloseError.Price);
		expect(createTrade).not.toHaveBeenCalled();
	});

	it("shows a wrong size at its field and a wrong stop below the form", () => {
		start("many");
		press("Confirm and save");
		expect(errorOf("Quantity (lots)")).toMatch(/positive decimal/);
		fill("Quantity (lots)", "1");
		fill("Initial stop price", "low");
		press("Confirm and save");
		expect(screen.getByRole("alert").textContent).toBe(
			"Could not save. Enter a positive decimal number.",
		);
	});
});
