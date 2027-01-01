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
import type { WriteIntent } from "@/lib/commands/types";
import type { OpenRisk } from "@/lib/open-risk";
import type { RuleContext } from "@/lib/risk-rule-evaluation";
import type { RiskRules } from "@/lib/risk-rules";
import { getRuleContext } from "@/server/riskRuleActions";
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

const held: OpenRisk = {
	id: 1,
	symbol: "EURUSDm",
	side: "LONG",
	entryDate: "2026-10-09T12:58:00.000Z",
	quantity: 0.4,
	risk: 400,
	unit: "lots",
};

function mockRules(rules: Partial<RiskRules>, enteredCount = 0) {
	vi.mocked(getRuleContext).mockResolvedValue({
		currency: "USD",
		version: {
			version: 3,
			timezone: "UTC",
			dayEndsAt: 0,
			rules: { v: 1, ...rules },
		},
		dayKey: "2026-10-09",
		realizedPnl: 0,
		missingPnlCount: 0,
		enteredCount,
		dayStartBalance: 10000,
		recentClosed: [],
	} as RuleContext);
}

function setup(child: ReactNode) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>{child}</QueryClientProvider>,
	);
}

/** One lot risks $1,000. */
function logEurusd(lots: string) {
	setup(<TradeEntryForm />);
	for (const [label, value] of [
		["Symbol", "EURUSD"],
		["Entry", "1.1"],
		["Size, lots", lots],
		["Stop", "1.09"],
	])
		fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
const button = () => screen.getByRole("button", { name: /^Log / }).textContent;

beforeEach(() => {
	localStorage.clear();
	mockRules({ maxTradeRiskAmount: "500", maxTradesPerDay: 3 });
	vi.mocked(getOpenRisk).mockResolvedValue([held]);
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("combined risk with an open trade", () => {
	const TOGETHER = "Risk is $600.00 with your open trade, limit $500.00";

	it("flags the sum when each trade alone is inside the limit", async () => {
		logEurusd("0.2");
		expect(await screen.findByText(TOGETHER)).toBeTruthy();
		expect(
			screen.getByText(/Together 0\.6 lots, \$600\.00 at risk\.$/),
		).toBeTruthy();
		expect(screen.getByText("The other rule is fine.")).toBeTruthy();
		expect(screen.queryByText(/^All/)).toBeNull();
		expect(button()).toBe("Log anyway, over your limit");
		expect(screen.getByText(/does not count your open trades/)).toBeTruthy();
		// The server would drop a reason here, so the form does not ask for one.
		expect(screen.queryByLabelText(/Why take it anyway/)).toBeNull();
	});

	it("shows the same line in the command palette", async () => {
		const params = {
			symbol: "EURUSD",
			side: "LONG",
			entryPrice: "1.1",
			quantity: "0.2",
			initialStopPrice: "1.09",
		};
		setup(
			<CommandPreview
				intent={{ type: "trade", params } as WriteIntent}
				onBack={vi.fn()}
				onSuccess={vi.fn()}
			/>,
		);
		expect(await screen.findByText(TOGETHER)).toBeTruthy();
	});

	it("adds the balance percent of both trades", async () => {
		mockRules({ maxTradeRiskPercent: "2.5" });
		logEurusd("0.2");
		fireEvent.click(await screen.findByText("Use your balance of $20,000.00"));
		expect(
			await screen.findByText("Risk is 3.00% with your open trade, limit 2.5%"),
		).toBeTruthy();
		expect(screen.queryByText(/fine/)).toBeNull();
	});

	it("keeps the count and the reason when this trade alone breaks the rule", async () => {
		logEurusd("0.6");
		expect(
			await screen.findByText(
				"Risk is $600.00, $1,000.00 with your open trade, limit $500.00",
			),
		).toBeTruthy();
		expect(button()).toBe("Log anyway, breaks 1 rule");
		expect(screen.getByLabelText(/Why take it anyway/)).toBeTruthy();
	});

	it("names no open trade that adds no risk", async () => {
		vi.mocked(getOpenRisk).mockResolvedValue([{ ...held, risk: 0 }]);
		logEurusd("0.6");
		expect(
			await screen.findByText("Risk is $600.00, limit $500.00"),
		).toBeTruthy();
	});

	it("gives no count when a stored rule and only the sum are over", async () => {
		mockRules({ maxTradeRiskAmount: "500", maxTradesPerDay: 3 }, 3);
		logEurusd("0.2");
		expect(await screen.findByText(TOGETHER)).toBeTruthy();
		expect(button()).toBe("Log anyway, over your limits");
		expect(screen.getByLabelText(/Why take it anyway/)).toBeTruthy();
	});

	it("stays fine when the sum is at the limit", async () => {
		logEurusd("0.1");
		expect(await screen.findByText("All 2 rules are fine.")).toBeTruthy();
		expect(button()).toBe("Log trade");
	});

	it.each([
		[
			"an open trade has no known risk",
			() => vi.mocked(getOpenRisk).mockResolvedValue([{ ...held, risk: null }]),
			/not checked: the risk of your open trade in this symbol is unknown/,
		],
		[
			"the open trades cannot be read",
			() => vi.mocked(getOpenRisk).mockRejectedValue(new Error("offline")),
			/not checked: could not read your open trades/,
		],
	])("does not call the limit fine when %s", async (_name, mock, line) => {
		mock();
		logEurusd("0.2");
		expect(await screen.findByText(line)).toBeTruthy();
		expect(screen.getByText("The other rule is fine.")).toBeTruthy();
		expect(button()).toBe("Log trade");
	});

	it("does not call the rules fine before the open trades arrive", async () => {
		vi.mocked(getOpenRisk).mockReturnValue(new Promise(() => {}));
		logEurusd("0.2");
		await waitFor(() => expect(getRuleContext).toHaveBeenCalled());
		expect(await screen.findByText("Checking rules…")).toBeTruthy();
		expect(screen.queryByText(/fine/)).toBeNull();
	});
});
