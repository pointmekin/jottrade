// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChallengeFields } from "@/components/challenge/challenge-fields";
import { type ChallengeForm, EMPTY_CHALLENGE } from "@/lib/challenge-form";
import { FIXED_LIMIT } from "@/lib/overall-limit";
import { DailyLossUnit, type RiskRules } from "@/lib/risk-rules";
import type { AccountRecord } from "@/server/portfolioActions";

const state = vi.hoisted(() => ({
	accounts: [] as unknown[],
	rules: undefined as unknown,
}));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => state }));
vi.mock("@/hooks/use-challenge", () => ({ useSavedRules: () => state.rules }));

const NO_LIMITS = {
	startingBalance: null,
	overallLossLimit: null,
	profitTarget: null,
	...FIXED_LIMIT,
};
const accountOf = (id: number, limits: Partial<AccountRecord> = {}) =>
	({
		id,
		name: `Account ${id}`,
		currency: "USD",
		reviewTimezone: "UTC",
		dayEndsAt: 0,
		...NO_LIMITS,
		...limits,
	}) as AccountRecord;
const MAIN = accountOf(1);
const PROP = accountOf(2, {
	startingBalance: "50000",
	overallLossLimit: "2000",
	profitTarget: "3000",
});
const FIVE_PERCENT: RiskRules = {
	v: 1,
	dailyLoss: { unit: DailyLossUnit.BalancePercent, value: "5" },
};
const LIMITS: ChallengeForm = {
	...EMPTY_CHALLENGE,
	startingBalance: "10000",
	overallLossLimit: "1000",
	profitTarget: "800",
};

const show = (account: AccountRecord, limits?: ChallengeForm) => (
	<ChallengeFields account={account} limits={limits} onTry={vi.fn()} />
);
const value = (label: string) =>
	screen.getByLabelText<HTMLInputElement>(label).value;
const type = (label: string, text: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value: text } });

beforeEach(() => {
	state.accounts = [MAIN, PROP];
	state.rules = undefined;
});
afterEach(cleanup);

it("fills in the limits of a prop account, also when its rules load later", () => {
	const { rerender } = render(show(MAIN));
	expect(screen.getByText(/the limits of Account 2/)).toBeDefined();
	type("From", "2026-01-05");
	state.rules = FIVE_PERCENT;
	rerender(show(MAIN));
	expect(value("Starting balance")).toBe("50000");
	expect(value("Daily loss limit")).toBe("5");
	expect(value("Daily loss unit")).toBe(DailyLossUnit.BalancePercent);
	expect(value("From")).toBe("2026-01-05");
});

it("does not change the unit of a daily loss that the trader typed", () => {
	const { rerender } = render(show(MAIN));
	type("From", "2026-01-05");
	type("Daily loss limit", "50");
	state.rules = FIVE_PERCENT;
	rerender(show(MAIN));
	expect(value("Daily loss limit")).toBe("50");
	expect(value("Daily loss unit")).toBe(DailyLossUnit.Amount);
	expect(screen.queryByText(/the limits of Account 2/)).toBeNull();
});

it("keeps what the trader typed after a test when the account changes, and follows the address", () => {
	const { rerender } = render(show(MAIN, LIMITS));
	type("Profit target", "1000");
	rerender(show(accountOf(3, { startingBalance: "7" }), LIMITS));
	expect(value("Profit target")).toBe("1000");
	expect(value("Starting balance")).toBe("10000");
	rerender(show(MAIN, { ...LIMITS, profitTarget: "900" }));
	expect(value("Profit target")).toBe("900");
});
