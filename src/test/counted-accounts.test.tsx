// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountRequired } from "@/components/account/account-required";
import { CountedAccounts } from "@/components/account/counted-accounts";
import { AccountKind } from "@/lib/account";
import { accountGroup } from "@/lib/account-group";
import { withUse } from "./accounts-mock";

const mocks = vi.hoisted(() => ({
	useAccounts: vi.fn(),
	setWithDemo: vi.fn(),
	setActiveAccount: vi.fn(),
}));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: mocks.useAccounts }));

const account = (id: number, name: string, extra = {}) => ({
	id,
	name,
	kind: AccountKind.Real as AccountKind,
	currency: "USD",
	balance: 100,
	isSample: false,
	archivedAt: null,
	tradeCount: 1,
	reviewTimezone: null,
	dayEndsAt: 0,
	weekStartsOn: 1,
	...extra,
});
const ACCOUNTS = [
	account(1, "One"),
	account(2, "Two"),
	account(3, "Three"),
	account(4, "Four"),
	account(5, "Practice", { kind: AccountKind.Demo }),
	account(6, "Euro", { currency: "EUR" }),
];

const show = (accounts = ACCOUNTS, withDemo = false) =>
	mocks.useAccounts.mockReturnValue(
		withUse({
			accounts,
			activeAccount: undefined,
			group: accountGroup(accounts, "USD", withDemo),
			setWithDemo: mocks.setWithDemo,
			setActiveAccount: mocks.setActiveAccount,
		}),
	);

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it("names three accounts, then all, and each one that is left out", () => {
	show();
	render(<CountedAccounts />);
	expect(screen.getByText("Counts One, Two, Three and 1 more.")).toBeTruthy();
	expect(
		screen.getByText("Left out: Practice (demo), Euro (EUR)."),
	).toBeTruthy();
	expect(screen.queryByText(/Days and times/)).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Show all" }));
	expect(screen.getByText("Counts One, Two, Three, Four.")).toBeTruthy();
});

it("counts the demo accounts, and leaves them out again", () => {
	show();
	const { rerender } = render(<CountedAccounts />);
	fireEvent.click(
		screen.getByRole("button", { name: "Include demo accounts" }),
	);
	expect(mocks.setWithDemo).toHaveBeenLastCalledWith(true);
	show(ACCOUNTS, true);
	rerender(<CountedAccounts />);
	fireEvent.click(
		screen.getByRole("button", { name: "Leave out demo accounts" }),
	);
	expect(mocks.setWithDemo).toHaveBeenLastCalledWith(false);
});

it("says so when no account counts", () => {
	show(ACCOUNTS.slice(4));
	render(<CountedAccounts />);
	expect(screen.getByText("No account counts here.")).toBeTruthy();
});

it("is not there with one account", () => {
	mocks.useAccounts.mockReturnValue({ accounts: ACCOUNTS, group: undefined });
	const { container } = render(<CountedAccounts />);
	expect(container.innerHTML).toBe("");
});

it("asks for one account with every account as a choice", () => {
	show();
	render(
		<AccountRequired reason="Trading rules belong to one account.">
			{(chosen) => <p>Rules of {chosen.name}</p>}
		</AccountRequired>,
	);
	expect(screen.queryByText(/^Rules of/)).toBeNull();
	expect(screen.getAllByRole("button")).toHaveLength(ACCOUNTS.length);
	fireEvent.click(screen.getByRole("button", { name: /^Euro/ }));
	expect(mocks.setActiveAccount).toHaveBeenCalledWith(6);
});
