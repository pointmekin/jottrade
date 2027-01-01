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
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TradeEntryForm } from "@/components/journal/TradeEntryForm";
import { toDateTimeLocalValue } from "@/lib/date";
import { TradeConfidence } from "@/lib/trade";
import { type TradeDraft, tradeDraftKey } from "@/lib/trade-draft";
import { calculateInitialRisk } from "@/lib/trade-risk";
import { createTrade } from "@/server/tradeActions";
import { withUse } from "./accounts-mock";

const state = vi.hoisted(() => ({
	accounts: [
		{ id: 7, name: "USD account", currency: "USD" },
		{ id: 8, name: "THB account", currency: "THB" },
	],
	activeAccount: { id: 7, name: "USD account", currency: "USD" },
	strategies: [] as { id: number; name: string; archivedAt: Date | null }[],
}));
vi.mock("@/server/tradeTemplateActions", () => ({
	getTradeTemplates: async () => [],
}));
vi.mock("@/server/tagActions", () => ({ getTags: async () => [] }));
vi.mock("@/server/savedSymbolActions", () => ({
	getSavedSymbols: async () => [],
}));
vi.mock("@/server/homeActions", () => ({ getHomeToday: vi.fn() }));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => withUse(state) }));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/server/tradeActions", () => ({ createTrade: vi.fn() }));
vi.mock("@/server/riskRuleActions", () => ({
	getRuleContext: async () => ({ version: null }),
}));
vi.mock("@/server/strategyActions", () => ({
	getStrategies: async () => state.strategies,
}));
vi.mock("@/server/tradeRiskActions", () => ({ getOpenRisk: async () => [] }));
vi.mock("@/server/getAnalytics", () => ({
	getAnalytics: async () => ({ stats: { totalBalance: 10000 } }),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const RATE = "Entry FX rate (USD per quote unit)";
const KEY_7 = tradeDraftKey("u1", 7);
const KEY_8 = tradeDraftKey("u1", 8);

function setup(child: ReactNode = <TradeEntryForm />) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>{child}</QueryClientProvider>,
	);
}
function fill(label: string, value: string) {
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
const input = (label: string) =>
	screen.getByLabelText(label) as HTMLInputElement;
function stored(key: string): TradeDraft {
	return JSON.parse(localStorage.getItem(key) ?? "null");
}
function fillTrade() {
	fill("Symbol", "AAPL");
	fill("Entry", "100");
	fill("Size, units", "2");
	fill("Note", "Waited for the retest.");
}
function storeDraft(values: TradeDraft["values"], key = KEY_7) {
	const draft: TradeDraft = {
		v: 1,
		draftId: "7b0f8a52-61f3-4c1e-9c51-1f6f0f4c2b10",
		savedAt: new Date().toISOString(),
		values,
	};
	localStorage.setItem(key, JSON.stringify(draft));
	return draft;
}

beforeEach(() => {
	localStorage.clear();
	state.activeAccount = state.accounts[0];
	state.strategies = [];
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

describe("log trade draft", () => {
	it.each([
		[
			"Balance when you opened it",
			"oops",
			"10000",
			"Balance must be nonnegative.",
		],
		[RATE, "oops", "1", "Enter a positive decimal number."],
		["Stop", "-1", "90", "Enter a positive decimal number."],
		[
			"Quote currency",
			"US1",
			"USD",
			"Enter a three-letter quote currency, e.g. USD, or leave blank.",
		],
	])(
		"explains invalid %s, focuses it, and saves the same draft after correction",
		async (label, invalid, valid, message) => {
			const view = setup();
			fillTrade();
			fill("Symbol", "SYNTHETIC");
			// The rate shows only for a quote currency that is not the account currency.
			if (label === RATE) fill("Quote currency", "THB");
			fill(label, invalid);
			await waitFor(() =>
				expect(stored(KEY_7)?.values.symbol).toBe("SYNTHETIC"),
			);
			const draftId = stored(KEY_7).draftId;
			state.activeAccount = state.accounts[1];
			view.rerender(
				<QueryClientProvider client={new QueryClient()}>
					<TradeEntryForm />
				</QueryClientProvider>,
			);
			fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
			await waitFor(() => expect(document.activeElement).toBe(input(label)));
			expect(createTrade).not.toHaveBeenCalled();
			expect(input(label).getAttribute("aria-invalid")).toBe("true");
			const error = screen.getByText(message);
			expect(
				input(label).getAttribute("aria-describedby")?.split(" "),
			).toContain(error.id);
			expect(error.parentElement).toBe(input(label).parentElement);
			expect(input("Note").value).toBe("Waited for the retest.");
			fill(label, valid);
			fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
			await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
			expect(vi.mocked(createTrade).mock.calls[0][0].data).toEqual(
				expect.objectContaining({
					portfolioId: 7,
					clientDraftId: draftId,
					notes: "Waited for the retest.",
				}),
			);
		},
	);

	it("keeps a malformed quote confirmation visible after switching to a known symbol", async () => {
		setup();
		fillTrade();
		fill("Symbol", "SYNTHETIC");
		fill("Quote currency", "US1");
		fill("Symbol", "EURUSD");
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() =>
			expect(document.activeElement).toBe(input("Quote currency")),
		);
		fill("Quote currency", "");
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
	});

	it("saves blank optional risk as unknown rather than zero", async () => {
		setup();
		fillTrade();
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		const data = vi.mocked(createTrade).mock.calls[0][0].data;
		expect(data.initialStopPrice).toBe("");
		expect(data.balanceAccount).toBe("");
		expect(data.entryQuoteToAccountRate).toBe("");
		const plan = calculateInitialRisk({ ...data, accountCurrency: "USD" });
		expect(plan.initialRiskAmount).toBeNull();
		expect(plan.initialRiskPercent).toBeNull();
	});

	it("writes the draft after a pause and restores it after a remount", async () => {
		const view = setup();
		fillTrade();
		await waitFor(() => expect(stored(KEY_7)?.values.symbol).toBe("AAPL"));
		expect(
			screen.getByText(/Draft on this device\. Not in your journal yet\./),
		).toBeTruthy();
		fill("Note", "Changed before close.");
		view.unmount();

		setup();
		expect(input("Symbol").value).toBe("AAPL");
		expect(input("Note").value).toBe("Changed before close.");
		expect(screen.getByText(/Last change/)).toBeTruthy();
	});

	it("writes the last change when the page goes away before the pause ends", () => {
		setup();
		fill("Symbol", "AAPL");
		expect(stored(KEY_7)).toBeNull();
		window.dispatchEvent(new Event("pagehide"));
		expect(stored(KEY_7)?.values.symbol).toBe("AAPL");
	});

	it("keeps the draft on its account and shows only the draft of the active account", () => {
		const view = setup();
		fillTrade();
		state.activeAccount = state.accounts[1];
		view.unmount();
		expect(stored(KEY_7).values.symbol).toBe("AAPL");

		const other = setup();
		expect((screen.getByLabelText("Account") as HTMLSelectElement).value).toBe(
			"8",
		);
		expect(input("Symbol").value).toBe("");
		expect(screen.queryByText(/Draft on this device/)).toBeNull();
		other.unmount();
		expect(localStorage.getItem(KEY_8)).toBeNull();

		state.activeAccount = state.accounts[0];
		setup();
		expect(input("Symbol").value).toBe("AAPL");
	});

	it("keeps the draft after a failed save and sends the same draft id on retry", async () => {
		vi.mocked(createTrade)
			.mockRejectedValueOnce(new Error("Network error"))
			.mockResolvedValueOnce({
				success: true,
				id: 5,
				duplicate: true,
				ruleCheck: null,
			});
		const onSuccess = vi.fn();
		setup(<TradeEntryForm onSuccess={onSuccess} />);
		fillTrade();
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() =>
			expect(screen.getByRole("alert").textContent).toContain(
				"Not saved. Your draft stays on this device.",
			),
		);
		expect(screen.getByRole("alert").textContent).toContain("Network error");
		expect(stored(KEY_7).values.notes).toBe("Waited for the retest.");

		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
		const [first, second] = vi
			.mocked(createTrade)
			.mock.calls.map(([call]) => call.data.clientDraftId);
		expect(first).toBe(stored(KEY_7)?.draftId ?? first);
		expect(second).toBe(first);
		expect(localStorage.getItem(KEY_7)).toBeNull();
		expect(toast.success).toHaveBeenCalledWith("Trade saved to journal");
	});

	it("sends the restored draft id and deletes the draft after a save", async () => {
		const draft = storeDraft({
			symbol: "AAPL",
			entryPrice: "100",
			quantity: "2",
		});
		setup();
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		expect(vi.mocked(createTrade).mock.calls[0][0].data.clientDraftId).toBe(
			draft.draftId,
		);
		await waitFor(() => expect(localStorage.getItem(KEY_7)).toBeNull());
	});

	it("keeps a draft that cannot be read until the user discards it", async () => {
		localStorage.setItem(KEY_7, "{bad json");
		setup();
		expect(screen.getByRole("alert").textContent).toContain(
			"This draft cannot be read. Discard it.",
		);
		fillTrade();
		await new Promise((resolve) => setTimeout(resolve, 600));
		expect(localStorage.getItem(KEY_7)).toBe("{bad json");

		fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
		fireEvent.click(screen.getByRole("button", { name: "Discard" }));
		expect(localStorage.getItem(KEY_7)).toBeNull();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("discards a restored draft after a confirmation", () => {
		storeDraft({ symbol: "AAPL" });
		setup();
		fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
		fireEvent.click(screen.getByRole("button", { name: "Keep draft" }));
		expect(localStorage.getItem(KEY_7)).not.toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
		fireEvent.click(screen.getByRole("button", { name: "Discard" }));
		expect(localStorage.getItem(KEY_7)).toBeNull();
		expect(input("Symbol").value).toBe("");
		expect(screen.queryByText(/Draft on this device/)).toBeNull();
	});

	it("drops a restored strategy that is archived", async () => {
		state.strategies = [{ id: 9, name: "Old setup", archivedAt: new Date() }];
		storeDraft({
			symbol: "AAPL",
			entryPrice: "100",
			quantity: "2",
			setupId: 9,
		});
		setup();
		await waitFor(() => expect(stored(KEY_7).values.setupId).toBeNull());
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		expect(vi.mocked(createTrade).mock.calls[0][0].data.setupId).toBeNull();
	});

	it("asks before a new prefilled trade replaces a stored draft", () => {
		storeDraft({ symbol: "AAPL" });
		const preset = { portfolioId: 7, symbol: "EURUSD", entryPrice: "1.1" };
		const view = setup(<TradeEntryForm initialDraft={preset} />);
		fireEvent.click(
			screen.getByRole("button", { name: "Continue your draft" }),
		);
		expect(input("Symbol").value).toBe("AAPL");
		view.unmount();

		setup(<TradeEntryForm initialDraft={preset} />);
		fireEvent.click(screen.getByRole("button", { name: "Start new" }));
		expect(input("Symbol").value).toBe("EURUSD");
		expect(localStorage.getItem(KEY_7)).toBeNull();
	});

	it("moves the values to another account, without the balance of the first one", async () => {
		setup();
		fillTrade();
		fill("Balance when you opened it", "10000");
		await waitFor(() => expect(stored(KEY_7)?.values.symbol).toBe("AAPL"));
		fireEvent.change(screen.getByLabelText("Account"), {
			target: { value: "8" },
		});

		expect(input("Symbol").value).toBe("AAPL");
		expect(input("Balance when you opened it").value).toBe("");
		expect(localStorage.getItem(KEY_7)).toBeNull();
		await waitFor(() => expect(stored(KEY_8)?.values.symbol).toBe("AAPL"));
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		expect(vi.mocked(createTrade).mock.calls[0][0].data.portfolioId).toBe(8);
		await waitFor(() =>
			expect(toast.success).toHaveBeenCalledWith("Trade saved to THB account"),
		);
	});

	it("keeps both drafts when the other account has its own", () => {
		storeDraft({ symbol: "EURUSD" }, KEY_8);
		setup();
		fillTrade();
		fireEvent.change(screen.getByLabelText("Account"), {
			target: { value: "8" },
		});
		expect(input("Symbol").value).toBe("EURUSD");
		expect(stored(KEY_7).values.symbol).toBe("AAPL");
	});
});

describe("values that the trader did not type", () => {
	const toAccount8 = () =>
		fireEvent.change(screen.getByLabelText("Account"), {
			target: { value: "8" },
		});
	const prefill = { portfolioId: 7, symbol: "XAUUSD", entryPrice: "4446" };

	it("keeps an unedited prefill as a draft", () => {
		const view = setup(
			<TradeEntryForm initialDraft={prefill} onCancel={() => view.unmount()} />,
		);
		fireEvent.click(screen.getByRole("button", { name: "Keep as draft" }));
		expect(stored(KEY_7).values.symbol).toBe("XAUUSD");
	});

	it("keeps an unedited prefill when the other account has a draft", () => {
		storeDraft({ symbol: "EURUSD" }, KEY_8);
		setup(<TradeEntryForm initialDraft={prefill} />);
		toAccount8();
		expect(input("Symbol").value).toBe("EURUSD");
		expect(stored(KEY_7).values.symbol).toBe("XAUUSD");
	});

	it("keeps the side when the account changes first", () => {
		setup();
		fireEvent.click(screen.getByRole("radio", { name: "Short" }));
		toAccount8();
		const short = screen.getByRole("radio", { name: "Short" });
		expect((short as HTMLInputElement).checked).toBe(true);
	});

	it("moves a draft that has only a choice", () => {
		const view = setup();
		fill("Confidence", TradeConfidence.High);
		toAccount8();
		view.unmount();
		expect(stored(KEY_8).values.confidence).toBe(TradeConfidence.High);
		expect(localStorage.getItem(KEY_7)).toBeNull();
	});

	it("writes no draft for an untouched form", () => {
		const view = setup();
		toAccount8();
		view.unmount();
		expect(localStorage.getItem(KEY_8)).toBeNull();
	});

	it("does not delete an unreadable draft when the account changes", () => {
		localStorage.setItem(KEY_7, "{");
		setup();
		fillTrade();
		toAccount8();
		expect(input("Symbol").value).toBe("AAPL");
		expect(localStorage.getItem(KEY_7)).toBe("{");
	});
});

describe("open and closed", () => {
	const status = (name: string) =>
		fireEvent.click(screen.getByRole("radio", { name }));

	it("shows the exit fields only for a closed trade, and saves an open trade without them", async () => {
		setup();
		fillTrade();
		expect(screen.queryByLabelText("Exit")).toBeNull();
		status("Closed");
		fill("Exit", "110");
		status("Open");
		expect(screen.queryByLabelText("Exit")).toBeNull();
		status("Closed");
		expect(input("Exit").value).toBe("110");
		status("Open");
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		expect(vi.mocked(createTrade).mock.calls[0][0].data.exitPrice).toBe("");
	});

	it("does not save a closed trade as open when the exit price is missing", async () => {
		setup();
		fillTrade();
		status("Closed");
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await screen.findByText("Enter the exit price to close the trade.");
		expect(document.activeElement).toBe(input("Exit"));
		expect(createTrade).not.toHaveBeenCalled();
	});

	it("opens on Closed for a restored exit", () => {
		storeDraft({ symbol: "AAPL", exitPrice: "110" });
		setup();
		expect(input("Exit").value).toBe("110");
	});
});

describe("fields behind the fold", () => {
	const fold = () => input("Note").closest("details") as HTMLDetailsElement;

	it("starts closed, and starts open for a restored value", () => {
		const view = setup();
		expect(fold().open).toBe(false);
		view.unmount();
		storeDraft({ notes: "Kept." });
		setup();
		expect(fold().open).toBe(true);
	});

	it("opens and gets focus when a hidden field has an error", async () => {
		setup();
		fillTrade();
		fill("Balance when you opened it", "oops");
		expect(fold().open).toBe(false);
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(fold().open).toBe(true));
		await waitFor(() =>
			expect(document.activeElement).toBe(input("Balance when you opened it")),
		);
		expect(createTrade).not.toHaveBeenCalled();
	});

	it("saves the confidence", async () => {
		setup();
		fillTrade();
		fill("Confidence", "HIGH");
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		expect(vi.mocked(createTrade).mock.calls[0][0].data.confidence).toBe(
			"HIGH",
		);
	});
});

describe("time and stop", () => {
	it("changes the time of today, or another day", async () => {
		setup();
		const today = toDateTimeLocalValue(new Date()).slice(0, 10);
		fill("Opened today at", "08:15");
		fireEvent.click(screen.getByRole("button", { name: "Choose another day" }));
		await waitFor(() => expect(document.activeElement).toBe(input("Opened")));
		expect(input("Opened").value).toBe(`${today}T08:15`);
		fill("Opened", "2026-01-05T09:30");
		expect(input("Opened").value).toBe("2026-01-05T09:30");
		fill("Opened", `${today}T09:30`);
		expect(input("Opened").value).toBe(`${today}T09:30`);
	});

	it("says what fixes a stop on the wrong side, and keeps it from the server", async () => {
		setup();
		fillTrade();
		fill("Entry", "4446.20");
		fill("Stop", "4500");
		const error = screen.getByText("A long needs its stop below 4,446.20.");
		expect(input("Stop").getAttribute("aria-invalid")).toBe("true");
		expect(input("Stop").getAttribute("aria-describedby")).toBe(error.id);
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(document.activeElement).toBe(input("Stop")));
		expect(createTrade).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("radio", { name: "Short" }));
		fireEvent.click(screen.getByRole("button", { name: "Log trade" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
	});
});
