// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	AccountSwitcher,
	PhoneAccountSwitcher,
} from "@/components/account/account-switcher";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AccountKind } from "@/lib/account";
import { BrokerConnectionStatus } from "@/lib/broker-connection";
import { withUse } from "./accounts-mock";

const account = (id: number, name: string, balance: number) => ({
	id,
	name,
	description: null,
	kind: AccountKind.Real as AccountKind,
	currency: "USD",
	isDefault: id === 1,
	tradeCount: 0,
	balance,
});

const state = vi.hoisted(() => ({
	accounts: [] as { id: number }[],
	connections: [] as unknown[],
	isError: false,
	isLoading: false,
	isFetching: false,
	refetch: vi.fn(),
	setActiveAccount: vi.fn(),
	withDemo: false,
	setWithDemo: vi.fn(),
	showAllAccounts: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, ...props }: ComponentProps<"a"> & { to: string }) => (
		<a href={to} {...props} />
	),
	useRouter: () => ({ navigate: vi.fn() }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => ({
			data: { user: { id: "u", email: "alice@jottrade.test" } },
		}),
	},
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-broker", () => ({
	useBrokerConnections: () => ({ data: state.connections }),
}));
vi.mock("@/server/portfolioActions", () => ({
	createAccount: vi.fn(),
	updateAccount: vi.fn(),
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => withUse({ ...state, activeAccount: state.accounts[0] }),
}));

const renderIn = (node: React.ReactNode) =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<SidebarProvider>{node}</SidebarProvider>
		</QueryClientProvider>,
	);

async function openMenu() {
	const trigger = screen.getByRole("button");
	act(() => trigger.focus());
	fireEvent.keyDown(trigger, { key: "Enter" });
	return { trigger, menu: await screen.findByRole("menu") };
}

beforeEach(() => {
	Element.prototype.scrollIntoView = vi.fn();
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	state.accounts = [
		account(1, "Exness main", 14034.92),
		account(2, "Prop", -20),
	];
	state.connections = [];
	state.isError = false;
	state.isLoading = false;
	state.isFetching = false;
});
afterEach(() => vi.clearAllMocks());

describe("account menu", () => {
	it("shows the account and its balance, and every account with its balance", async () => {
		renderIn(<AccountSwitcher />);
		const { trigger, menu } = await openMenu();

		expect(trigger.textContent).toBe("Exness main$14,034.92");
		const items = within(menu).getAllByRole("menuitem");
		expect(items.map((item) => item.textContent?.trim())).toEqual([
			"All accounts2 accounts$14,014.92",
			"Exness main$14,034.92",
			"Prop-$20.00",
			"New account",
			"Settings",
			"Profilealice@jottrade.test",
			"Sign out",
		]);
		expect(items[1].getAttribute("aria-current")).toBe("true");
		fireEvent.click(items[2]);
		expect(state.setActiveAccount).toHaveBeenCalledWith(2);
	});

	it("adds the accounts of one currency, and leaves out demo until it is chosen", async () => {
		state.accounts = [
			account(1, "Main", 100),
			account(2, "Prop", 50),
			{ ...account(3, "Practice", 7), kind: AccountKind.Demo },
			{ ...account(4, "Euro", 900), currency: "EUR" },
		];
		renderIn(<AccountSwitcher />);
		const { menu } = await openMenu();
		const [all] = within(menu).getAllByRole("menuitem");
		expect(all.textContent).toBe(
			"All USD accounts2 accounts, without demo$150.00 USD",
		);
		fireEvent.click(
			within(menu).getByRole("menuitemcheckbox", {
				name: "Include demo accounts",
			}),
		);
		expect(state.setWithDemo).toHaveBeenCalledWith(true);
		fireEvent.click(all);
		expect(state.showAllAccounts).toHaveBeenCalledWith("USD");
	});

	it("has no row for all accounts when there is nothing to add", async () => {
		state.accounts = [
			account(1, "Main", 100),
			{ ...account(2, "Euro", 900), currency: "EUR" },
		];
		renderIn(<AccountSwitcher />);
		const { menu } = await openMenu();
		expect(within(menu).queryByText(/^All/)).toBeNull();
		expect(
			within(menu).queryByRole("menuitemcheckbox", {
				name: "Include demo accounts",
			}),
		).toBeNull();
	});

	it("names the currency when an account is not in US dollars", () => {
		state.accounts = [
			account(1, "Main", 5),
			{ ...account(2, "Euro", 7), currency: "EUR" },
		];
		renderIn(<AccountSwitcher />);
		expect(screen.getByRole("button").textContent).toBe("Main$5.00 USD");
	});

	it("says which account needs attention and why", async () => {
		state.connections = [
			{
				portfolioId: 1,
				status: BrokerConnectionStatus.Active,
				lastError: null,
				reviews: [],
			},
			{
				portfolioId: 2,
				status: BrokerConnectionStatus.KeyRejected,
				lastError: "No access",
				reviews: [],
			},
		];
		renderIn(<PhoneAccountSwitcher />);
		expect(
			screen.getByRole("img", { name: "An account needs attention" }),
		).toBeTruthy();
		const { menu } = await openMenu();
		expect(
			within(menu).getByRole("menuitem", {
				name: /^Prop\s*Broker key rejected/,
			}),
		).toBeTruthy();
	});

	it("shows that the accounts load", async () => {
		state.accounts = [];
		state.isLoading = true;
		state.isFetching = true;
		renderIn(<PhoneAccountSwitcher />);
		const { menu } = await openMenu();
		expect(within(menu).getByRole("status").textContent).toBe(
			"Loading accounts",
		);
		expect(within(menu).queryByRole("alert")).toBeNull();
	});

	it("shows a load error, keeps the menu open on Retry and moves focus to the loaded list", async () => {
		state.accounts = [];
		state.isError = true;
		state.refetch.mockResolvedValue({ isSuccess: true });
		renderIn(<AccountSwitcher />);
		expect(screen.getByRole("alert").textContent).toBe("Accounts did not load");

		const { menu } = await openMenu();
		expect(within(menu).getByRole("alert").textContent).toContain(
			"did not load",
		);
		await act(async () => {
			fireEvent.click(within(menu).getByRole("menuitem", { name: "Retry" }));
		});

		expect(state.refetch).toHaveBeenCalledOnce();
		// Radix reads the arrow keys only on the menu itself or on an item.
		expect(document.activeElement?.getAttribute("role")).toMatch(
			/^menu(item)?$/,
		);
		expect(
			within(menu).getByRole("menuitem", { name: "Sign out" }),
		).toBeTruthy();
	});

	it("shows an empty state that offers a new account", async () => {
		state.accounts = [];
		renderIn(<AccountSwitcher />);
		const { menu } = await openMenu();
		expect(within(menu).getByText(/No accounts yet/)).toBeTruthy();
		expect(within(menu).queryByRole("alert")).toBeNull();
		expect(
			within(menu).getByRole("menuitem", { name: "New account" }),
		).toBeTruthy();
	});

	it("returns focus to its button on Escape and after the New account dialog", async () => {
		renderIn(<PhoneAccountSwitcher />);
		const { trigger, menu } = await openMenu();
		fireEvent.keyDown(menu, { key: "Escape" });
		await vi.waitFor(() => expect(document.activeElement).toBe(trigger));

		await openMenu();
		fireEvent.click(screen.getByRole("menuitem", { name: "New account" }));
		const dialog = await screen.findByRole("dialog", { name: "New account" });
		fireEvent.keyDown(dialog, { key: "Escape" });
		await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
	});
});
