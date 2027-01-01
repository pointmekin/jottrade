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
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPreview } from "@/components/command-palette/command-preview";
import type { WriteIntent } from "@/lib/commands/types";
import {
	RiskRuleKind,
	RuleOutcome,
	type StoredRuleCheck,
} from "@/lib/risk-rule-evaluation";
import { RiskCaptureSource } from "@/lib/trade-risk-schema";
import { addCashFlow } from "@/server/cashFlowActions";
import { createTrade } from "@/server/tradeActions";
import { withUse } from "./accounts-mock";

const state = vi.hoisted(() => ({
	accounts: [{ id: 7, name: "Main account", currency: "USD" }],
	activeAccount: { id: 7, name: "Main account", currency: "USD" },
}));
vi.mock("@/server/savedSymbolActions", () => ({
	getSavedSymbols: async () => [],
}));
vi.mock("@/server/homeActions", () => ({ getHomeToday: vi.fn() }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => withUse(state),
}));
vi.mock("@/hooks/use-account-entries", () => ({}));
vi.mock("@/server/tradeActions", () => ({ createTrade: vi.fn() }));
vi.mock("@/server/riskRuleActions", () => ({
	getRuleContext: async () => ({ version: null }),
}));
vi.mock("@/server/tradeRiskActions", () => ({ getOpenRisk: async () => [] }));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("@/server/cashFlowActions", () => ({ addCashFlow: vi.fn() }));
vi.mock("sonner", () => ({
	toast: { success: vi.fn(), warning: vi.fn() },
}));
const STORED_CHECK: StoredRuleCheck = {
	v: 1,
	version: 3,
	timezone: "UTC",
	dayEndsAt: 0,
	dayKey: "2026-10-09",
	evaluatedAt: "2026-10-09T14:00:00Z",
	captureSource: RiskCaptureSource.Command,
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
};
const trade: WriteIntent = {
	type: "trade",
	params: {
		symbol: "XAUUSDM",
		side: "SHORT",
		entryPrice: "4550",
		targetPrice: "4500",
		quantity: "0.01",
	},
};
function setup(intent: WriteIntent = trade) {
	const client = new QueryClient({
		defaultOptions: { mutations: { retry: false } },
	});
	const invalidate = vi
		.spyOn(client, "invalidateQueries")
		.mockResolvedValue(undefined);
	const onSuccess = vi.fn();
	const onBack = vi.fn();
	render(
		<QueryClientProvider client={client}>
			<CommandPreview intent={intent} onBack={onBack} onSuccess={onSuccess} />
		</QueryClientProvider>,
	);
	return { invalidate, onSuccess, onBack };
}
beforeEach(() => {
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
	state.accounts = [{ id: 7, name: "Main account", currency: "USD" }];
});
describe("command confirmation", () => {
	it("previews without writing, then saves unchanged lots and target", async () => {
		const { onSuccess, invalidate } = setup();
		expect(createTrade).not.toHaveBeenCalled();
		expect(
			(screen.getByLabelText("Quantity (lots)") as HTMLInputElement).value,
		).toBe("0.01");
		fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
		await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
		expect(createTrade).toHaveBeenCalledWith({
			data: expect.objectContaining({
				portfolioId: 7,
				symbol: "XAUUSDM",
				side: "SHORT",
				entryPrice: "4550",
				quantity: "0.01",
				targetPrice: "4500",
			}),
		});
		expect(invalidate).toHaveBeenCalledWith({ queryKey: ["analytics"] });
		expect(invalidate).toHaveBeenCalledWith({
			queryKey: ["strategy-performance"],
		});
	});
	it("lets users complete missing fields", async () => {
		setup({ type: "trade", params: { symbol: "EURUSD", side: "LONG" } });
		fireEvent.change(screen.getByLabelText("Entry price"), {
			target: { value: "1.1735" },
		});
		fireEvent.change(screen.getByLabelText("Quantity (lots)"), {
			target: { value: "0.1" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
	});
	it.each([
		["DEPOSIT", 250],
		["WITHDRAWAL", -250],
	] as const)("saves %s with the accounting sign", async (kind, amount) => {
		setup({ type: "account-entry", params: { kind, amount: "250" } });
		fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
		await waitFor(() =>
			expect(addCashFlow).toHaveBeenCalledWith({
				data: expect.objectContaining({ kind, amount, portfolioId: 7 }),
			}),
		);
	});
	it("blocks currency mismatches and missing accounts", () => {
		setup({
			type: "account-entry",
			params: { kind: "DEPOSIT", amount: "100", currency: "THB" },
		});
		expect(
			screen
				.getByRole("button", { name: "Confirm and save" })
				.hasAttribute("disabled"),
		).toBe(true);
		expect(screen.getByRole("alert").textContent).toContain("THB");
	});
	it("blocks duplicate saves while pending", async () => {
		let resolveSave: (() => void) | undefined;
		vi.mocked(createTrade).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveSave = () =>
						resolve({
							success: true,
							id: 1,
							duplicate: false,
							ruleCheck: null,
						});
				}),
		);
		setup();
		const button = screen.getByRole("button", { name: "Confirm and save" });
		fireEvent.click(button);
		fireEvent.click(button);
		await waitFor(() => expect(createTrade).toHaveBeenCalledOnce());
		await act(async () => resolveSave?.());
	});
	it("keeps values after an error", async () => {
		vi.mocked(createTrade).mockRejectedValueOnce(new Error("Database failure"));
		const { onSuccess } = setup();
		fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Could not save",
		);
		expect(
			(screen.getByLabelText("Entry price") as HTMLInputElement).value,
		).toBe("4550");
		expect(onSuccess).not.toHaveBeenCalled();
	});
	it("goes back without saving", () => {
		const { onBack } = setup();
		fireEvent.click(screen.getByRole("button", { name: "Back" }));
		expect(onBack).toHaveBeenCalledOnce();
		expect(createTrade).not.toHaveBeenCalled();
	});

	describe("trade identity", () => {
		const OTHER_ACCOUNT = { id: 8, name: "Second account", currency: "USD" };
		const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
		const LOST = new Error("Failed to fetch");

		/** Keeps trades by user and identity, as the unique index of the database does. */
		function commitThenLose(responses: ("lost" | "failed")[]) {
			const stored = new Map<string, { id: number; portfolioId: number }>();
			vi.mocked(createTrade).mockImplementation(async ({ data }) => {
				const response = responses.shift();
				if (response === "failed") throw LOST;
				const key = data.clientDraftId ?? `none-${stored.size}`;
				const existing = stored.get(key);
				const row = existing ?? {
					id: stored.size + 1,
					portfolioId: data.portfolioId,
				};
				stored.set(key, row);
				if (response === "lost") throw LOST;
				return {
					success: true,
					id: row.id,
					duplicate: Boolean(existing),
					ruleCheck: null,
				};
			});
			return stored;
		}
		const confirm = () =>
			fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
		const failOnce = async () => {
			const calls = vi.mocked(createTrade).mock.calls.length;
			confirm();
			await waitFor(() => expect(createTrade).toHaveBeenCalledTimes(calls + 1));
			await screen.findByRole("alert");
		};
		const chooseAccount = (id: number) =>
			fireEvent.change(screen.getByLabelText("Account"), {
				target: { value: String(id) },
			});
		const sentIds = () =>
			vi
				.mocked(createTrade)
				.mock.calls.map(([call]) => call.data.clientDraftId);

		it("makes one trade when the server saved it and the response was lost", async () => {
			const stored = commitThenLose(["lost", "lost"]);
			const { onSuccess } = setup();
			await failOnce();
			await failOnce();
			confirm();
			await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
			expect(stored.size).toBe(1);
			const [first, second, third] = sentIds();
			expect(first).toMatch(UUID);
			expect([second, third]).toEqual([first, first]);
			expect(toast.success).toHaveBeenCalledWith("Trade logged");
			expect(toast.warning).not.toHaveBeenCalled();
		});

		it("keeps the identity after an edit and says that the edit may be missing", async () => {
			const stored = commitThenLose(["lost"]);
			const { onSuccess } = setup();
			await failOnce();
			fireEvent.change(screen.getByLabelText("Entry price"), {
				target: { value: "4560" },
			});
			confirm();
			await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
			expect(stored.size).toBe(1);
			expect(new Set(sentIds()).size).toBe(1);
			expect(toast.warning).toHaveBeenCalledWith(
				"An earlier try had already saved this trade.",
				expect.anything(),
			);
			expect(toast.success).not.toHaveBeenCalled();
		});

		it("saves the edit with no warning when the first try did not save", async () => {
			const stored = commitThenLose(["failed"]);
			const { onSuccess } = setup();
			await failOnce();
			fireEvent.change(screen.getByLabelText("Entry price"), {
				target: { value: "4560" },
			});
			confirm();
			await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
			expect(stored.size).toBe(1);
			expect(vi.mocked(createTrade).mock.lastCall?.[0].data.entryPrice).toBe(
				"4560",
			);
			expect(toast.warning).not.toHaveBeenCalled();
		});

		it("never uses the identity of one account for another", async () => {
			state.accounts = [...state.accounts, OTHER_ACCOUNT];
			const stored = commitThenLose(["lost", "lost"]);
			const { onSuccess } = setup();
			await failOnce();
			chooseAccount(8);
			await failOnce();
			chooseAccount(7);
			confirm();
			await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
			const [first, other, again] = sentIds();
			expect(other).toMatch(UUID);
			expect(other).not.toBe(first);
			expect(again).toBe(first);
			expect([...stored.values()].map((row) => row.portfolioId)).toEqual([
				7, 8,
			]);
		});

		it("starts a new identity after a cancel and for each new trade", async () => {
			commitThenLose(["failed"]);
			setup();
			await failOnce();
			cleanup();
			for (let trades = 0; trades < 2; trades += 1) {
				const { onSuccess } = setup();
				confirm();
				await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
				cleanup();
			}
			expect(new Set(sentIds()).size).toBe(3);
		});

		it("shows the stored rule check when a retry finds the trade", async () => {
			vi.mocked(createTrade).mockRejectedValueOnce(LOST).mockResolvedValueOnce({
				success: true,
				id: 1,
				duplicate: true,
				ruleCheck: STORED_CHECK,
			});
			const { onSuccess } = setup();
			await failOnce();
			confirm();
			await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
			expect(toast.warning).toHaveBeenCalledExactlyOnceWith(
				"The saved rule check is different from the preview.",
				{ description: "Trades per day: 5 of 3 · Violated" },
			);
		});
	});
});
