// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChallengeFields } from "@/components/challenge/challenge-fields";
import { ChallengePage } from "@/components/challenge/challenge-page";
import { isInUse } from "@/lib/account";
import { type ChallengeForm, EMPTY_CHALLENGE } from "@/lib/challenge-form";
import { FIXED_LIMIT } from "@/lib/overall-limit";
import { DailyLossUnit, type RiskRules } from "@/lib/risk-rules";
import type { AccountRecord } from "@/server/portfolioActions";

const state = vi.hoisted(() => ({
	accounts: [] as AccountRecord[],
	activeAccount: undefined as AccountRecord | undefined,
	rules: undefined as unknown,
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		...state,
		accountsInUse: state.accounts.filter(isInUse),
	}),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children: ReactNode }) => children,
}));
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
		archivedAt: null,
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
	state.activeAccount = MAIN;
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

it("does not offer an archived account or its limits, but keeps one that is open to read", () => {
	state.accounts = [MAIN, { ...PROP, archivedAt: "2026-02-01" }];
	const page = (account?: number) => (
		<ChallengePage search={{ account }} onSearchChange={vi.fn()} />
	);
	const choices = () =>
		screen
			.getAllByRole("option", { name: /^Account/ })
			.map(({ textContent }) => textContent);
	const { rerender } = render(page());
	expect(choices()).toEqual(["Account 1, USD"]);
	expect(value("Starting balance")).toBe("");
	rerender(page(PROP.id));
	expect(choices()).toEqual(["Account 1, USD", "Account 2, USD"]);
	expect(value("Starting balance")).toBe("50000");
});
