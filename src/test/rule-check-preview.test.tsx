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
import { CommandPreview } from "@/components/command-palette/command-preview";
import { TradeEntryForm } from "@/components/journal/TradeEntryForm";
import type { WriteIntent } from "@/lib/commands/types";
import {
	RiskRuleKind,
	type RuleContext,
	RuleOutcome,
} from "@/lib/risk-rule-evaluation";
import { DailyLossUnit, RULES_DISCLAIMER } from "@/lib/risk-rules";
import { getRuleContext } from "@/server/riskRuleActions";
import { createTrade } from "@/server/tradeActions";
import { getOpenRisk } from "@/server/tradeRiskActions";
import { withUse } from "./accounts-mock";

const state = vi.hoisted(() => ({
	accounts: [{ id: 7, name: "Main account", currency: "USD" }],
	activeAccount: { id: 7, name: "Main account", currency: "USD" },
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
vi.mock("@/hooks/use-account-entries", () => ({}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/server/tradeActions", () => ({ createTrade: vi.fn() }));
vi.mock("@/server/cashFlowActions", () => ({ addCashFlow: vi.fn() }));
vi.mock("@/server/strategyActions", () => ({ getStrategies: async () => [] }));
vi.mock("@/server/riskRuleActions", () => ({ getRuleContext: vi.fn() }));
vi.mock("@/server/tradeRiskActions", () => ({ getOpenRisk: vi.fn() }));
vi.mock("@/server/getAnalytics", () => ({
	getAnalytics: async () => ({ stats: { totalBalance: 20000 } }),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children }: { to: string; children: ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn() } }));

const NOW = new Date("2026-10-09T14:00:00Z");

const context: RuleContext = {
	currency: "USD",
	version: {
		version: 3,
		timezone: "America/New_York",
		dayEndsAt: 0,
		rules: {
			v: 1,
			maxTradeRiskAmount: "500",
			dailyLoss: { unit: DailyLossUnit.Amount, value: "300" },
			maxTradesPerDay: 3,
			cooldown: { afterLosses: 1, minutes: 30 },
		},
	},
	dayKey: "2026-10-09",
	realizedPnl: -100,
	missingPnlCount: 0,
	enteredCount: 3,
	dayStartBalance: 10000,
	recentClosed: [{ exitDate: "2026-10-09T13:45:00.000Z", netPnl: -100 }],
};

const trade: WriteIntent = {
	type: "trade",
	params: {
		symbol: "EURUSD",
		side: "LONG",
		entryPrice: "1.1",
		quantity: "1",
		initialStopPrice: "1.09",
	},
};

function setup(child: ReactNode) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>{child}</QueryClientProvider>,
	);
}

function fill(label: string, value: string) {
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

const ruleCheck = () => screen.findByRole("region", { name: "Rule check" });

beforeEach(() => {
	localStorage.clear();
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(NOW);
	vi.mocked(getRuleContext).mockResolvedValue(context);
	vi.mocked(getOpenRisk).mockResolvedValue([]);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe("rule check preview", () => {
	it("shows the same text in the log form and the command palette", async () => {
		setup(<TradeEntryForm />);
		fill("Symbol", "EURUSD");
		fill("Entry", "1.1");
		fill("Size, lots", "1");
		fill("Stop", "1.09");
		const manual = (await ruleCheck()).textContent;
		cleanup();

		setup(
			<CommandPreview intent={trade} onBack={vi.fn()} onSuccess={vi.fn()} />,
		);
		const command = (await ruleCheck()).textContent;

		expect(command).toBe(manual);
		expect(manual).toContain("Risk is $1,000.00, limit $500.00");
		expect(manual).toContain("The other rule is fine.");
		expect(manual).toContain("This is trade 4 today, limit 3");
		expect(manual).toContain("Cooldown after 1 loss: wait until 10:15");
		expect(manual).toContain(
			"Main account, Fri 9 Oct, America/New_York, rules v3",
		);
		expect(manual).toContain(RULES_DISCLAIMER);
		const calls = vi.mocked(getRuleContext).mock.calls;
		expect(calls[0][0]).toEqual(calls.at(-1)?.[0]);
		expect(calls[0][0]).toEqual({
			data: { portfolioId: 7, entryDate: "2026-10-09T14:00:00.000Z" },
		});
	});

	it("keeps the values of a close when the trader clears the entry date", async () => {
		setup(
			<CommandPreview intent={trade} onBack={vi.fn()} onSuccess={vi.fn()} />,
		);
		await ruleCheck();
		fill("Exit price", "1.2");
		fill("Entry date", "");
		expect(screen.queryByRole("region", { name: "Rule check" })).toBeNull();
		expect(screen.getByLabelText<HTMLInputElement>("Exit price").value).toBe(
			"1.2",
		);
		fill("Entry date", "2026-10-09T10:00");
		await ruleCheck();
	});

	it("shows Unknown for a missing stop and does not block the log button", async () => {
		setup(<TradeEntryForm />);
		fill("Symbol", "EURUSD");
		fill("Entry", "1.1");
		fill("Size, lots", "1");

		expect((await ruleCheck()).textContent).toContain(
			"Risk per trade not checked: no initial stop recorded",
		);
		expect(
			screen.getByRole<HTMLButtonElement>("button", {
				name: /^Log (trade|anyway)/,
			}).disabled,
		).toBe(false);
	});

	it("links to the settings when the account has no rules", async () => {
		vi.mocked(getRuleContext).mockResolvedValue({
			...context,
			version: null,
			dayKey: null,
		});
		setup(<TradeEntryForm />);

		await screen.findByText(/No rules for this account/);
		expect(
			screen.getByRole("link", { name: "Set rules" }).getAttribute("href"),
		).toBe("/settings/rules");
	});

	it("keeps the log button on when the context fails, and retries", async () => {
		vi.mocked(getRuleContext).mockRejectedValueOnce(new Error("Network"));
		setup(<TradeEntryForm />);

		expect((await screen.findByRole("alert")).textContent).toBe(
			"Could not check rules. You can still log the trade.",
		);
		expect(
			screen.getByRole<HTMLButtonElement>("button", {
				name: /^Log (trade|anyway)/,
			}).disabled,
		).toBe(false);
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		await waitFor(() => expect(getRuleContext).toHaveBeenCalledTimes(2));
		await ruleCheck();
	});

	it("shows the note field only when a rule is violated, and sends the note", async () => {
		vi.mocked(createTrade).mockResolvedValue({
			success: true,
			id: 1,
			duplicate: false,
			ruleCheck: null,
		});
		setup(<TradeEntryForm />);
		fill("Symbol", "EURUSD");
		fill("Entry", "1.1");
		fill("Size, lots", "1");
		fill("Stop", "1.09");
		await ruleCheck();

		fill("Why take it anyway? (optional)", "News setup.");
		fireEvent.click(
			screen.getByRole("button", { name: /^Log (trade|anyway)/ }),
		);

		await waitFor(() =>
			expect(createTrade).toHaveBeenCalledWith({
				data: expect.objectContaining({ ruleNote: "News setup." }),
			}),
		);
	});

	it("hides the note field when no rule is violated", async () => {
		vi.mocked(getRuleContext).mockResolvedValue({
			...context,
			enteredCount: 0,
			recentClosed: [],
			version: { ...context.version, rules: { v: 1, maxTradesPerDay: 3 } },
		} as RuleContext);
		setup(<TradeEntryForm />);
		fill("Symbol", "EURUSD");

		expect((await ruleCheck()).textContent).toContain("Your rule is fine.");
		expect(
			screen.queryByLabelText("Why take it anyway? (optional)"),
		).toBeNull();
	});

	it("shows the stored result when the server result differs from the preview", async () => {
		vi.mocked(createTrade).mockResolvedValue({
			success: true,
			id: 1,
			duplicate: false,
			ruleCheck: {
				v: 1,
				version: 3,
				timezone: "America/New_York",
				dayEndsAt: 0,
				dayKey: "2026-10-09",
				evaluatedAt: NOW.toISOString(),
				captureSource: "MANUAL",
				outcomes: [
					{
						kind: RiskRuleKind.DailyTradeCount,
						outcome: RuleOutcome.Violated,
						limit: 3,
						actual: 5,
						reason: null,
						until: null,
					},
				],
				acknowledged: true,
				note: null,
				reason: null,
			},
		});
		setup(<TradeEntryForm />);
		fill("Symbol", "EURUSD");
		fill("Entry", "1.1");
		fill("Size, lots", "1");
		await ruleCheck();

		fireEvent.click(
			screen.getByRole("button", { name: /^Log (trade|anyway)/ }),
		);

		await waitFor(() =>
			expect(toast.warning).toHaveBeenCalledWith(
				"The saved rule check is different from the preview.",
				{ description: "Trades per day: 5 of 3 · Violated" },
			),
		);
	});

	it("names the cost on the button, and still saves", async () => {
		vi.mocked(createTrade).mockResolvedValue({
			success: true,
			id: 1,
			duplicate: false,
			ruleCheck: null,
		});
		setup(<TradeEntryForm />);
		fillEurusd("1");
		fireEvent.click(
			await screen.findByRole("button", { name: "Log anyway, breaks 3 rules" }),
		);
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
	});

	it("breaks a required stop only when the trade is complete without one", async () => {
		vi.mocked(getRuleContext).mockResolvedValue({
			...context,
			version: { ...context.version, rules: { v: 1, requireStop: true } },
		} as RuleContext);
		setup(<TradeEntryForm />);
		expect((await ruleCheck()).textContent).toContain(
			"Required stop not checked: enter valid prices and quantity",
		);
		expect(screen.getByRole("button", { name: "Log trade" })).toBeTruthy();

		fill("Symbol", "EURUSD");
		fill("Entry", "1.1");
		fill("Size, lots", "1");
		expect((await ruleCheck()).textContent).toContain(
			"This trade has no stop, and your rule needs one",
		);
		expect(
			screen.getByRole<HTMLButtonElement>("button", {
				name: "Log anyway, breaks 1 rule",
			}).disabled,
		).toBe(false);

		fill("Stop", "1.09");
		expect((await ruleCheck()).textContent).toContain("Your rule is fine.");
		expect(screen.getByRole("button", { name: "Log trade" })).toBeTruthy();
	});

	it("never counts an unknown rule as kept", async () => {
		vi.mocked(getRuleContext).mockResolvedValue({
			...context,
			version: {
				...context.version,
				rules: { v: 1, maxTradeRiskAmount: "500" },
			},
		} as RuleContext);
		setup(<TradeEntryForm />);
		fill("Symbol", "EURUSD");
		const text = (await ruleCheck()).textContent;
		expect(text).toContain("Risk per trade not checked");
		expect(text).not.toContain("fine");
	});
});

function fillEurusd(quantity: string) {
	fill("Symbol", "EURUSD");
	fill("Entry", "1.1");
	fill("Size, lots", quantity);
	fill("Stop", "1.09");
}

describe("suggested size and open trades", () => {
	it("fills the size that fits every loss limit", async () => {
		setup(<TradeEntryForm />);
		fillEurusd("1");
		// $200 is left today, and the daily loss rule breaks at the limit.
		fireEvent.click(
			await screen.findByRole("button", {
				name: "Up to 0.19 lots keeps you inside your loss limits",
			}),
		);
		expect(
			(screen.getByLabelText("Size, lots") as HTMLInputElement).value,
		).toBe("0.19");
	});

	it("asks for the balance when a limit is a share of it, and offers the recorded one", async () => {
		vi.mocked(getRuleContext).mockResolvedValue({
			...context,
			version: {
				...context.version,
				rules: { v: 1, maxTradeRiskPercent: "1" },
			},
		} as RuleContext);
		setup(<TradeEntryForm />);
		fillEurusd("1");
		await screen.findByText(
			"Add your balance to see the size that fits your loss limits.",
		);
		fireEvent.click(
			await screen.findByRole("button", {
				name: "Use your balance of $20,000.00",
			}),
		);
		expect(screen.getByText("5.00%")).toBeTruthy();
		expect(
			screen.getByRole("button", {
				name: "Up to 0.20 lots keeps you inside your loss limits",
			}),
		).toBeTruthy();
	});

	it("names a missing stop", () => {
		setup(<TradeEntryForm />);
		fill("Symbol", "EURUSD");
		fill("Entry", "1.1");
		expect(screen.getByText("Add a stop to see your risk.")).toBeTruthy();
		expect(screen.queryByText(/keeps you inside/)).toBeNull();
	});
});
