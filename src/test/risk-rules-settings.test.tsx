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
import { afterEach, describe, expect, it, vi } from "vitest";
import { DailyLossUnit, RULES_DISCLAIMER } from "@/lib/risk-rules";
import type { RuleSuggestion } from "@/lib/rule-suggestion";

const mocks = vi.hoisted(() => ({
	getRiskRules: vi.fn(),
	saveRiskRules: vi.fn(),
	clearRiskRules: vi.fn(),
	navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
	useNavigate: () => mocks.navigate,
}));
vi.mock("@/server/riskRuleActions", () => mocks);
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "alice" } } }) },
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		activeAccount: { id: 2, name: "Prop Challenge", currency: "USD" },
	}),
}));

const { RiskRulesSettings } = await import(
	"@/components/settings/risk-rules-settings"
);

// Radix Checkbox measures itself; jsdom has no ResizeObserver.
vi.stubGlobal(
	"ResizeObserver",
	class {
		observe() {}
		unobserve() {}
		disconnect() {}
	},
);

const NEW_YORK = "America/New_York";
const VERSION_3 = {
	version: 3,
	rules: {
		v: 1,
		maxTradeRiskAmount: "250",
		dailyLoss: { unit: DailyLossUnit.BalancePercent, value: "2" },
		maxTradesPerDay: 3,
		cooldown: { afterLosses: 2, minutes: 30 },
	},
	timezone: NEW_YORK,
	dayEndsAt: 0,
	effectiveFrom: new Date("2026-10-09T18:05:00Z"),
};

function renderRules(state: object, suggestion?: RuleSuggestion) {
	mocks.getRiskRules.mockResolvedValue({
		reviewTimezone: NEW_YORK,
		dayEndsAt: 0,
		...state,
	});
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<QueryClientProvider client={client}>
			<RiskRulesSettings suggestion={suggestion} />
		</QueryClientProvider>,
	);
	return client;
}

const field = (label: RegExp) => screen.getByLabelText(label);
const type = (label: RegExp, value: string) =>
	fireEvent.change(field(label), { target: { value } });

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("RiskRulesSettings", () => {
	it("asks for the review timezone first", async () => {
		renderRules({ current: null, reviewTimezone: null });
		expect(
			(
				await screen.findByRole("link", { name: "Choose your review timezone" })
			).getAttribute("href"),
		).toBe("/settings/reviews");
		expect(screen.queryByRole("button", { name: "Save rules" })).toBeNull();
	});

	it("shows the empty state and the disclaimer", async () => {
		renderRules({ current: null });
		expect(
			await screen.findByText(/^Limits for .+\. Each one is optional\.$/),
		).toBeTruthy();
		expect(screen.getByRole("note").textContent).toBe(RULES_DISCLAIMER);
		expect(screen.queryByText(/^Version/)).toBeNull();
		expect(screen.queryByRole("button", { name: "Clear rules" })).toBeNull();
	});

	it("shows the version, the effective time and the timezone", async () => {
		renderRules({ current: VERSION_3 });
		expect(
			await screen.findByText(
				"Version 3, since Oct 9, 2026, 14:05. Days end at midnight America/New_York.",
			),
		).toBeTruthy();
		expect(
			(field(/Max risk per trade \(USD\)/) as HTMLInputElement).value,
		).toBe("250");
		expect((field(/Max trades per day/) as HTMLInputElement).value).toBe("3");
		expect(screen.queryByText(/Your review timezone is now/)).toBeNull();
	});

	it("fills in a suggestion from Insights, and saves it only on Save rules", async () => {
		mocks.saveRiskRules.mockResolvedValue({ saved: true });
		renderRules({ current: VERSION_3 }, { afterLosses: 1, minutes: 60 });
		expect(
			await screen.findByText(/Nothing is saved until you press Save rules/),
		).toBeTruthy();
		const value = (label: RegExp) => (field(label) as HTMLInputElement).value;
		expect(value(/Losing trades in a row/)).toBe("1");
		expect(value(/Wait \(minutes\)/)).toBe("60");
		expect(value(/Max trades per day/)).toBe("3");
		expect(mocks.saveRiskRules).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
		await screen.findByText("Rules saved.");
		expect(mocks.saveRiskRules.mock.calls[0][0].data.rules).toMatchObject({
			maxTradesPerDay: 3,
			cooldown: { afterLosses: 1, minutes: 60 },
		});
		expect(mocks.navigate).toHaveBeenCalledWith({
			to: "/settings/rules",
			search: {},
			replace: true,
		});
	});

	it("keeps a saved limit that is stricter than the suggestion", async () => {
		renderRules({ current: VERSION_3 }, { tradesPerDay: 5 });
		expect(await screen.findByText(/^This rule is already set\./)).toBeTruthy();
		expect(screen.queryByText(/Filled in from your Insights/)).toBeNull();
		expect((field(/Max trades per day/) as HTMLInputElement).value).toBe("3");
	});

	it("tells when the review timezone changed after the save", async () => {
		renderRules({ current: VERSION_3, reviewTimezone: "UTC" });
		expect(
			await screen.findByText(
				"Rules use days that end at midnight America/New_York. Your day now ends at midnight UTC. Save the rules to use it.",
			),
		).toBeTruthy();
	});

	it("saves the filled limits and reports a new version", async () => {
		mocks.saveRiskRules.mockResolvedValue({ saved: true });
		renderRules({ current: null });
		await screen.findByRole("button", { name: "Save rules" });
		type(/Max risk per trade \(%/, "1");
		type(/Daily loss limit/, "500");
		type(/Wait \(minutes\)/, "15");
		fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
		expect(await screen.findByText("Rules saved.")).toBeTruthy();
		expect(mocks.saveRiskRules).toHaveBeenCalledWith({
			data: {
				portfolioId: 2,
				rules: {
					maxTradeRiskPercent: "1",
					dailyLoss: { unit: DailyLossUnit.Amount, value: "500" },
					cooldown: { afterLosses: 1, minutes: 15 },
				},
			},
		});
	});

	it("reports a save with no change", async () => {
		mocks.saveRiskRules.mockResolvedValue({ saved: false });
		renderRules({ current: VERSION_3 });
		fireEvent.click(await screen.findByRole("button", { name: "Save rules" }));
		expect(
			await screen.findByText("No change. Nothing was saved."),
		).toBeTruthy();
	});

	it("saves a required stop alone, and shows a saved one", async () => {
		mocks.saveRiskRules.mockResolvedValue({ saved: true });
		renderRules({ current: null });
		const box = await screen.findByRole("checkbox", {
			name: "Every trade needs a stop",
		});
		expect(box.getAttribute("aria-checked")).toBe("false");
		fireEvent.click(box);
		fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
		await screen.findByText("Rules saved.");
		expect(mocks.saveRiskRules).toHaveBeenCalledWith({
			data: { portfolioId: 2, rules: { requireStop: true } },
		});
		cleanup();

		renderRules({
			current: { ...VERSION_3, rules: { v: 1, requireStop: true } },
		});
		expect(
			(
				await screen.findByRole("checkbox", {
					name: "Every trade needs a stop",
				})
			).getAttribute("aria-checked"),
		).toBe("true");
	});

	it("saves the two rules about open positions, and shows saved ones", async () => {
		mocks.saveRiskRules.mockResolvedValue({ saved: true });
		renderRules({ current: null });
		const name = "No adds to a losing trade";
		const box = await screen.findByRole("checkbox", { name });
		expect(box.getAttribute("aria-checked")).toBe("false");
		fireEvent.click(box);
		type(/Max open positions/, "2");
		fireEvent.click(screen.getByRole("button", { name: "Save rules" }));
		await screen.findByText("Rules saved.");
		const rules = { noLosingAdds: true, maxOpenPositions: 2 };
		expect(mocks.saveRiskRules).toHaveBeenCalledWith({
			data: { portfolioId: 2, rules },
		});
		cleanup();

		renderRules({ current: { ...VERSION_3, rules: { v: 1, ...rules } } });
		expect(
			(await screen.findByRole("checkbox", { name })).getAttribute(
				"aria-checked",
			),
		).toBe("true");
		expect((field(/Max open positions/) as HTMLInputElement).value).toBe("2");
	});

	it("does not send an empty set", async () => {
		renderRules({ current: null });
		fireEvent.click(await screen.findByRole("button", { name: "Save rules" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Set one or more limits, or clear the rules.",
		);
		expect(mocks.saveRiskRules).not.toHaveBeenCalled();
	});

	it("shows the server error", async () => {
		mocks.saveRiskRules.mockRejectedValue(new Error("Account not found."));
		renderRules({ current: VERSION_3 });
		fireEvent.click(await screen.findByRole("button", { name: "Save rules" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Account not found.",
		);
	});

	it.each([
		["Save rules", mocks.saveRiskRules],
		["Clear rules", mocks.clearRiskRules],
	])(
		"refreshes the rules and the entry preview after %s",
		async (name, action) => {
			action.mockResolvedValue({ saved: true });
			const client = renderRules({ current: VERSION_3 });
			const invalidate = vi.spyOn(client, "invalidateQueries");
			fireEvent.click(await screen.findByRole("button", { name }));
			await waitFor(() =>
				expect(
					invalidate.mock.calls.map(([filters]) => filters?.queryKey),
				).toEqual([
					["risk-rules"],
					["rule-context"],
					["home-today"],
					["rule-compliance"],
					["calendar-rule-breaks"],
					["rule-insights"],
				]),
			);
		},
	);

	it("clears the rules", async () => {
		mocks.clearRiskRules.mockResolvedValue({ saved: true });
		renderRules({ current: VERSION_3 });
		fireEvent.click(await screen.findByRole("button", { name: "Clear rules" }));
		await waitFor(() =>
			expect(mocks.clearRiskRules).toHaveBeenCalledWith({
				data: { portfolioId: 2 },
			}),
		);
	});
});
