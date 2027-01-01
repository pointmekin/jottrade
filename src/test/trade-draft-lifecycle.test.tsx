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
import { copyText } from "@/lib/copy-text";
import { DEVICE_STORAGE_ERROR } from "@/lib/review-autosave";
import { clearUserDrafts } from "@/lib/review-draft";
import {
	TRADE_DRAFT_SAVE_DELAY_MS,
	type TradeDraft,
	tradeDraftKey,
} from "@/lib/trade-draft";
import { createTrade } from "@/server/tradeActions";
import { withUse } from "./accounts-mock";

const account = vi.hoisted(() => ({ id: 7, name: "Main", currency: "USD" }));
vi.mock("@/server/tradeTemplateActions", () => ({
	getTradeTemplates: async () => [],
}));
vi.mock("@/server/tagActions", () => ({ getTags: async () => [] }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => withUse({ accounts: [account], activeAccount: account }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/lib/copy-text", () => ({ copyText: vi.fn() }));
vi.mock("@/server/savedSymbolActions", () => ({
	getSavedSymbols: async () => [],
}));
vi.mock("@/server/homeActions", () => ({ getHomeToday: vi.fn() }));
vi.mock("@/server/tradeActions", () => ({ createTrade: vi.fn() }));
vi.mock("@/server/riskRuleActions", () => ({
	getRuleContext: async () => ({ version: null }),
}));
vi.mock("@/server/strategyActions", () => ({ getStrategies: async () => [] }));
vi.mock("@/server/tradeRiskActions", () => ({ getOpenRisk: async () => [] }));
vi.mock("@/server/getAnalytics", () => ({
	getAnalytics: async () => ({ stats: { totalBalance: 10000 } }),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const KEY = tradeDraftKey("u1", account.id);

function setup() {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<TradeEntryForm onCancel={vi.fn()} />
		</QueryClientProvider>,
	);
}
function fill(label: string, value: string) {
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function fillTrade() {
	fill("Symbol", "AAPL");
	fill("Entry", "100");
	fill("Size, units", "2");
	fill("Note", "Waited for the retest.");
}
const press = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));
const stored = (): TradeDraft | null =>
	JSON.parse(localStorage.getItem(KEY) ?? "null");
function setVisibility(state: DocumentVisibilityState) {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
	document.dispatchEvent(new Event("visibilitychange"));
}
const hidePage = () => setVisibility("hidden");
const pastTheDelay = () =>
	new Promise((resolve) => setTimeout(resolve, TRADE_DRAFT_SAVE_DELAY_MS + 50));
const failWrites = () =>
	vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
		throw new DOMException("Full", "QuotaExceededError");
	});

beforeEach(() => {
	localStorage.clear();
	vi.mocked(createTrade).mockResolvedValue({
		success: true,
		id: 1,
		duplicate: false,
		ruleCheck: null,
	});
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

describe("a phone session that is interrupted", () => {
	it("writes the last change once when the page becomes hidden", async () => {
		const write = vi.spyOn(Storage.prototype, "setItem");
		setup();
		fill("Symbol", "AAPL");
		hidePage();
		expect(stored()?.values.symbol).toBe("AAPL");
		window.dispatchEvent(new Event("pagehide"));
		await pastTheDelay();
		expect(write).toHaveBeenCalledOnce();
		expect(createTrade).not.toHaveBeenCalled();
	});

	it("does not write early when the page becomes visible", () => {
		setup();
		fill("Symbol", "AAPL");
		setVisibility("visible");
		expect(stored()).toBeNull();
	});

	it("does not bring a draft back after sign-out deletes it", () => {
		const view = setup();
		fill("Symbol", "AAPL");
		hidePage();
		fill("Symbol", "MSFT");
		clearUserDrafts("u1");
		hidePage();
		window.dispatchEvent(new Event("pagehide"));
		view.unmount();
		expect(stored()).toBeNull();
	});

	it("makes one trade and leaves no draft when the page is hidden during and after a save", async () => {
		const view = setup();
		fillTrade();
		press("Log trade");
		hidePage();
		await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
		hidePage();
		view.unmount();
		expect(stored()).toBeNull();
		expect(createTrade).toHaveBeenCalledOnce();
	});
});

describe("a device that cannot store the draft", () => {
	it("says so, copies the trade, and stores it when storage works again", async () => {
		const write = failWrites();
		setup();
		fillTrade();
		hidePage();
		expect((await screen.findByRole("alert")).textContent).toBe(
			DEVICE_STORAGE_ERROR,
		);
		press("Copy trade");
		await waitFor(() =>
			expect(toast.success).toHaveBeenCalledWith("Trade copied."),
		);
		const text = vi.mocked(copyText).mock.calls[0][0];
		for (const line of [
			"Symbol: AAPL",
			"Side: Long",
			"Entry: 100",
			"Size: 2",
			"Note: Waited for the retest.",
		])
			expect(text.split("\n")).toContain(line);

		write.mockRestore();
		hidePage();
		await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
		expect(stored()?.values.symbol).toBe("AAPL");
	});

	it("says when the copy fails", async () => {
		vi.mocked(copyText).mockRejectedValueOnce(new Error("Refused"));
		failWrites();
		setup();
		fillTrade();
		hidePage();
		await screen.findByRole("alert");
		press("Copy trade");
		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"Could not copy. Select your text and copy it.",
			),
		);
	});

	it("opens the form when the browser blocks storage, and does not promise a draft", async () => {
		vi.mocked(createTrade).mockRejectedValueOnce(new Error("Network error"));
		vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
			throw new DOMException("Blocked", "SecurityError");
		});
		setup();
		expect(screen.getByRole("alert").textContent).toBe(DEVICE_STORAGE_ERROR);
		expect(screen.queryByRole("button", { name: "Copy trade" })).toBeNull();
		fillTrade();
		expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
		press("Log trade");
		expect(await screen.findByText("Not saved. Network error")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Copy trade" })).toBeTruthy();
	});
});
