// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TradeEntryForm } from "@/components/journal/TradeEntryForm";
import { flushTradeDrafts } from "@/hooks/use-trade-draft";
import { InstrumentKind, QuantityUnit } from "@/lib/instruments";
import { TradeSide } from "@/lib/trade";
import type { TradeCaptureDraft } from "@/lib/trade-capture";
import {
	TRADE_DRAFT_SAVE_DELAY_MS,
	type TradeDraft,
	tradeDraftKey,
} from "@/lib/trade-draft";
import type { TradeTemplate } from "@/lib/trade-template";
import { createTrade } from "@/server/tradeActions";
import { createTradeTemplate } from "@/server/tradeTemplateActions";
import { withUse } from "./accounts-mock";

const MAIN = { id: 7, name: "Main", currency: "USD", isSample: false };
const SAMPLE = { id: 8, name: "Sample", currency: "USD", isSample: true };
const OTHER = { id: 9, name: "Second", currency: "USD", isSample: false };
const server = vi.hoisted(() => ({
	templates: [] as unknown[],
	wait: Promise.resolve(),
}));
// The real menu moves the focus with measured sizes, which jsdom does not have.
vi.mock("@/components/ui/dropdown-menu", () => {
	const Pass = ({ children }: { children: ReactNode }) => <>{children}</>;
	return {
		DropdownMenu: Pass,
		DropdownMenuContent: Pass,
		DropdownMenuItem: ({
			children,
			onSelect,
		}: {
			children: ReactNode;
			onSelect?: () => void;
		}) => (
			<button type="button" role="menuitem" onClick={onSelect}>
				{children}
			</button>
		),
		DropdownMenuSeparator: () => null,
		DropdownMenuTrigger: Pass,
	};
});
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () =>
		withUse({ accounts: [MAIN, SAMPLE, OTHER], activeAccount: MAIN }),
}));
vi.mock("@/hooks/use-account-balance", () => ({
	useAccountBalance: () => undefined,
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/server/savedSymbolActions", () => ({
	getSavedSymbols: async () => [],
}));
vi.mock("@/server/homeActions", () => ({ getHomeToday: vi.fn() }));
vi.mock("@/server/tradeActions", () => ({ createTrade: vi.fn() }));
vi.mock("@/server/tradeTemplateActions", () => ({
	getTradeTemplates: async () => {
		await server.wait;
		return server.templates;
	},
	createTradeTemplate: vi.fn(async () => ({ id: 5 })),
}));
vi.mock("@/server/tagActions", () => ({
	getTags: async () => [{ id: 3, name: "News", color: "gray" }],
}));
vi.mock("@/server/riskRuleActions", () => ({
	getRuleContext: async () => ({ version: null }),
}));
vi.mock("@/server/strategyActions", () => ({
	getStrategies: async () => [
		{ id: 1, name: "Breakout", archivedAt: null, criteria: [] },
		{ id: 2, name: "Old range", archivedAt: new Date(), criteria: [] },
	],
}));
vi.mock("@/server/tradeRiskActions", () => ({ getOpenRisk: async () => [] }));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const KEY = tradeDraftKey("u1", MAIN.id);
const stored = (): TradeDraft | null =>
	JSON.parse(localStorage.getItem(KEY) ?? "null");
const pastTheDelay = () =>
	new Promise((resolve) => setTimeout(resolve, TRADE_DRAFT_SAVE_DELAY_MS + 50));

const gold: TradeTemplate = {
	id: 1,
	name: "Gold open",
	values: { symbol: "XAUUSD", side: TradeSide.Short, quantity: "0.1" },
	sampleAccountId: null,
	defaultAccountIds: [],
};
const copy: TradeCaptureDraft = {
	portfolioId: MAIN.id,
	symbol: "AAPL",
	side: TradeSide.Long,
	quantity: "2",
	setupId: 1,
	tagIds: [3],
	market: InstrumentKind.Stock,
	sizeUnit: QuantityUnit.Shares,
	pointValue: "1",
	confirmedUnitQuoteCurrency: "USD",
};

/** Opens a new form for each press, as the panel does. */
function Panel({ initialDraft }: { initialDraft?: TradeCaptureDraft }) {
	const [count, setCount] = useState(0);
	return (
		<>
			<button
				type="button"
				onClick={() => {
					flushTradeDrafts();
					setCount(count + 1);
				}}
			>
				Open again
			</button>
			<TradeEntryForm
				key={count}
				initialDraft={initialDraft}
				onCancel={vi.fn()}
			/>
		</>
	);
}
function setup(initialDraft?: TradeCaptureDraft) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<Panel initialDraft={initialDraft} />
		</QueryClientProvider>,
	);
}
const field = (label: string | RegExp) =>
	screen.getByLabelText<HTMLInputElement>(label);
const fill = (label: string | RegExp, value: string) =>
	fireEvent.change(field(label), { target: { value } });
const press = (name: string | RegExp) =>
	fireEvent.click(screen.getByRole("button", { name }));
const choose = (name: RegExp) =>
	fireEvent.click(screen.getByRole("menuitem", { name }));
const keepDraft = (symbol: string) =>
	localStorage.setItem(
		KEY,
		JSON.stringify({
			v: 1,
			draftId: "3f0c1a52-6b1d-4f0e-9a53-0d6c1b2a7e11",
			savedAt: new Date().toISOString(),
			values: { symbol, side: TradeSide.Long, quantity: "5" },
		}),
	);

beforeEach(() => {
	// Radix Checkbox measures itself; jsdom has no ResizeObserver.
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	localStorage.clear();
	server.templates = [];
	server.wait = Promise.resolve();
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

describe("the copy of a trade", () => {
	it("opens with the kind of trade, and saves nothing by itself", async () => {
		setup(copy);
		expect(field("Symbol").value).toBe("AAPL");
		expect(field("Size, shares").value).toBe("2");
		expect(field("Value of one point").value).toBe("1");
		expect(field("Entry").value).toBe("");
		expect(field("Note").value).toBe("");
		expect(await screen.findByText("News")).toBeTruthy();
		await pastTheDelay();
		expect(stored()).toBeNull();
		expect(createTrade).not.toHaveBeenCalled();
	});

	it("sends the strategy, the tags and the contract with Log", async () => {
		setup(copy);
		fill("Entry", "100");
		press("Log trade");
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		const { data } = vi.mocked(createTrade).mock.calls[0][0];
		expect(data).toMatchObject({
			...copy,
			exitPrice: "",
			notes: "",
			entryPrice: "100",
		});
		expect(data).not.toHaveProperty("templateId");
	});

	it("asks before it replaces a draft", () => {
		keepDraft("MSFT");
		setup(copy);
		expect(screen.queryByLabelText("Symbol")).toBeNull();
		expect(stored()?.values.symbol).toBe("MSFT");
		press("Continue your draft");
		expect(field("Symbol").value).toBe("MSFT");
	});

	it("replaces the draft only after the trader says so", () => {
		keepDraft("MSFT");
		setup(copy);
		press("Start new");
		expect(field("Symbol").value).toBe("AAPL");
		expect(field("Size, shares").value).toBe("2");
		expect(stored()).toBeNull();
	});

	it("finds what the trader typed a moment before", () => {
		setup(copy);
		fill("Entry", "101");
		press("Open again");
		press("Continue your draft");
		expect(field("Entry").value).toBe("101");
	});

	it("starts without an archived strategy, and says so", async () => {
		setup({ ...copy, setupId: 2 });
		expect(await screen.findByText(/“Old range” is archived/)).toBeTruthy();
		expect(field("Strategy").value).toBe("");
		await pastTheDelay();
		expect(stored()).toBeNull();
	});

	it("leaves the strategy and the tags of the sample account behind", async () => {
		setup({ ...copy, portfolioId: SAMPLE.id });
		await screen.findByText("News");
		fireEvent.change(field("Account"), { target: { value: "7" } });
		expect(field("Symbol").value).toBe("AAPL");
		expect(field("Strategy").value).toBe("");
		expect(screen.queryByText("News")).toBeNull();
	});
});

describe("templates", () => {
	const byDefault = { ...gold, defaultAccountIds: [MAIN.id] };

	it("shows nothing new to a trader without one", async () => {
		setup();
		await pastTheDelay();
		expect(screen.queryByRole("button", { name: /template/i })).toBeNull();
	});

	it("starts a new trade with the default, and makes no draft", async () => {
		server.templates = [byDefault];
		setup();
		await waitFor(() => expect(field("Symbol").value).toBe("XAUUSD"));
		expect(
			screen.getByRole("button", { name: "Template: Gold open" }),
		).toBeTruthy();
		press("Cancel");
		await pastTheDelay();
		expect(stored()).toBeNull();
	});

	it("never puts the default over a draft", async () => {
		server.templates = [byDefault];
		keepDraft("MSFT");
		setup();
		await screen.findByRole("button", { name: "Start from a template" });
		expect(field("Symbol").value).toBe("MSFT");
		expect(field(/^Size,/).value).toBe("5");
	});

	it("never puts a late default over typed work", async () => {
		server.templates = [byDefault];
		let arrive = () => {};
		server.wait = new Promise((resolve) => {
			arrive = resolve;
		});
		setup();
		fill("Entry", "4000");
		arrive();
		await screen.findByRole("button", { name: "Start from a template" });
		expect(field("Entry").value).toBe("4000");
		expect(field("Symbol").value).toBe("");
	});

	it("asks before it replaces typed values", async () => {
		server.templates = [gold];
		setup();
		await screen.findByRole("button", { name: "Start from a template" });
		fill("Symbol", "EURUSD");
		fill("Entry", "1.1");
		choose(/Gold open/);
		expect(
			screen.getByText("“Gold open” replaces the symbol in this form."),
		).toBeTruthy();
		press("Keep mine");
		expect(field("Symbol").value).toBe("EURUSD");
		choose(/Gold open/);
		press("Replace");
		expect(field("Symbol").value).toBe("XAUUSD");
		expect(field("Entry").value).toBe("1.1");
		await pastTheDelay();
		expect(stored()?.values).toMatchObject({
			symbol: "XAUUSD",
			entryPrice: "1.1",
		});
	});

	it("keeps what the trader types below the question, and the choice of Closed", async () => {
		server.templates = [gold];
		setup();
		await screen.findByRole("button", { name: "Start from a template" });
		fill("Symbol", "EURUSD");
		fireEvent.click(screen.getByText("Closed"));
		choose(/Gold open/);
		fill("Entry", "1.1");
		fill(/^Size,/, "3");
		expect(
			screen.getByText(
				"“Gold open” replaces the symbol and size in this form.",
			),
		).toBeTruthy();
		press("Replace");
		expect(field("Symbol").value).toBe("XAUUSD");
		expect(field("Entry").value).toBe("1.1");
		expect(field("Exit")).toBeTruthy();
	});

	it("starts with the default of the account that the trader changes to", async () => {
		server.templates = [{ ...byDefault, defaultAccountIds: [OTHER.id] }];
		setup();
		await screen.findByRole("button", { name: "Start from a template" });
		fireEvent.change(field("Account"), { target: { value: String(OTHER.id) } });
		await waitFor(() => expect(field("Symbol").value).toBe("XAUUSD"));
		await pastTheDelay();
		expect(localStorage).toHaveLength(0);
	});

	it("keeps a copy that took a template, also in another account", async () => {
		server.templates = [{ ...gold, values: { fees: "2" } }];
		setup(copy);
		await screen.findByRole("button", { name: "Start from a template" });
		choose(/Gold open/);
		fireEvent.change(field("Account"), { target: { value: String(OTHER.id) } });
		expect(field("Symbol").value).toBe("AAPL");
	});

	it("does not take the default along to another account", async () => {
		server.templates = [byDefault];
		setup();
		await waitFor(() => expect(field("Symbol").value).toBe("XAUUSD"));
		fireEvent.change(field("Account"), { target: { value: "8" } });
		expect(field("Symbol").value).toBe("");
		expect(screen.queryByRole("button", { name: /template/i })).toBeNull();
	});

	it("says that the strategy of the default is archived, and makes no draft", async () => {
		server.templates = [
			{ ...byDefault, values: { ...gold.values, setupId: 2 } },
		];
		setup();
		expect(await screen.findByText(/“Old range” is archived/)).toBeTruthy();
		await pastTheDelay();
		expect(stored()).toBeNull();
	});

	it("saves the chosen parts, and does not log the trade", async () => {
		setup(copy);
		fill("Entry", "100");
		press("Save as template");
		fireEvent.change(screen.getByLabelText("Name"), {
			target: { value: "Apple" },
		});
		expect(screen.getByRole("checkbox", { name: "Entry" })).toHaveProperty(
			"ariaChecked",
			"false",
		);
		fireEvent.click(screen.getByRole("checkbox", { name: "Size" }));
		const form = screen.getByLabelText("Name").closest("form");
		if (!form) throw new Error("No form");
		act(() => {
			// Two presses of Enter before React draws again.
			form.requestSubmit();
			form.requestSubmit();
		});
		expect(await screen.findByText("“Apple” is saved.")).toBeTruthy();
		expect(createTradeTemplate).toHaveBeenCalledOnce();
		const kept: Partial<TradeCaptureDraft> = { ...copy };
		delete kept.portfolioId;
		delete kept.quantity;
		expect(vi.mocked(createTradeTemplate).mock.calls[0][0]).toEqual({
			data: {
				name: "Apple",
				values: kept,
				portfolioId: MAIN.id,
				isDefault: false,
			},
		});
		expect(createTrade).not.toHaveBeenCalled();
	});

	it("says that a template is saved only until the form is empty again", async () => {
		setup();
		fill("Symbol", "EURUSD");
		press("Save as template");
		fill("Name", "Euro");
		press("Save template");
		expect(await screen.findByText("“Euro” is saved.")).toBeTruthy();
		fill("Symbol", "");
		fill("Symbol", "GBPUSD");
		expect(
			screen.getByRole("button", { name: "Save as template" }),
		).toBeTruthy();
		expect(screen.queryByText("“Euro” is saved.")).toBeNull();
	});
});
