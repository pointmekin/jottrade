// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountFormDialog } from "@/components/account/account-form-dialog";
import { AccountKind } from "@/lib/account";
import type { CurrencyUse } from "@/lib/account-currency";
import { Broker } from "@/lib/broker";
import { getCurrencyUse, updateAccount } from "@/server/portfolioActions";

vi.mock("@/server/portfolioActions", () => ({
	createAccount: vi.fn(),
	updateAccount: vi.fn(),
	getCurrencyUse: vi.fn(),
}));

const EMPTY: CurrencyUse = {
	currency: "USD",
	trades: 0,
	deposits: 0,
	otherEntries: 0,
	hasLimits: false,
	hasRuleAmounts: false,
	broker: null,
	brokerCurrency: null,
	calculatedTrades: 0,
	deletedTrades: 0,
};
const holds = (use: Partial<CurrencyUse>) =>
	vi.mocked(getCurrencyUse).mockResolvedValue({ ...EMPTY, ...use });
beforeEach(() => {
	vi.clearAllMocks();
	holds({});
});

afterEach(cleanup);

function Harness() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button type="button" onClick={() => setOpen(true)}>
				Open
			</button>
			<AccountFormDialog open={open} onOpenChange={setOpen} />
		</>
	);
}

describe("AccountFormDialog", () => {
	it("returns focus to the opener on close", async () => {
		render(
			<QueryClientProvider client={new QueryClient()}>
				<Harness />
			</QueryClientProvider>,
		);
		const opener = screen.getByRole("button", { name: "Open" });
		opener.focus();
		fireEvent.click(opener);
		await screen.findByRole("dialog");

		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

		await waitFor(() => expect(document.activeElement).toBe(opener));
	});
});

describe("prop challenge limits", () => {
	const account = {
		id: 3,
		name: "Funded",
		description: null,
		kind: AccountKind.Real,
		currency: "USD",
		isDefault: false,
		isSample: false,
		reviewTimezone: null,
		dayEndsAt: 0,
		weekStartsOn: 1,
		tradeCount: 0,
		balance: 0,
		startingBalance: null,
		overallLossLimit: null,
		profitTarget: null,
	};
	const renderForm = (patch: Partial<typeof limits> = {}) =>
		render(
			<QueryClientProvider client={new QueryClient()}>
				<AccountFormDialog
					open
					onOpenChange={() => {}}
					account={{ ...account, ...patch }}
				/>
			</QueryClientProvider>,
		);
	const limits = { startingBalance: "10000", overallLossLimit: "1000" };
	const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
	const group = () =>
		screen.getByText("Prop challenge limits").closest("details");

	it("are closed and empty for an account without them", async () => {
		renderForm();
		expect(group()?.open).toBe(false);
		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
		await waitFor(() =>
			expect(vi.mocked(updateAccount).mock.lastCall?.[0].data).toMatchObject({
				id: 3,
				startingBalance: "",
				overallLossLimit: "",
				profitTarget: "",
			}),
		);
	});

	it("open with the saved values, and open again for an error", async () => {
		vi.mocked(updateAccount).mockClear();
		renderForm(limits);
		expect(group()?.open).toBe(true);
		expect(field("Overall loss limit").value).toBe("1000");
		fireEvent.change(field("Overall loss limit"), {
			target: { value: "20000" },
		});
		const details = group();
		if (details) details.open = false;
		if (details) fireEvent(details, new Event("toggle"));
		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
		expect(
			await screen.findByText(/not more than the starting balance/),
		).toBeTruthy();
		await waitFor(() => expect(group()?.open).toBe(true));
		expect(updateAccount).not.toHaveBeenCalled();
	});
});

describe("account currency", () => {
	const account = {
		id: 3,
		name: "Main",
		description: null,
		kind: AccountKind.Real,
		currency: "EUR",
		isDefault: false,
		isSample: false,
		reviewTimezone: null,
		dayEndsAt: 0,
		weekStartsOn: 1,
		tradeCount: 3,
		balance: 0,
		startingBalance: null,
		overallLossLimit: null,
		profitTarget: null,
	};
	const renderForm = () =>
		render(
			<QueryClientProvider
				client={
					new QueryClient({ defaultOptions: { queries: { retry: false } } })
				}
			>
				<AccountFormDialog open onOpenChange={() => {}} account={account} />
			</QueryClientProvider>,
		);
	const currencyField = () =>
		screen.getByRole<HTMLButtonElement>("combobox", {
			name: "Account currency",
		});
	const save = async () => {
		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
		await waitFor(() => expect(updateAccount).toHaveBeenCalled());
		return vi.mocked(updateAccount).mock.lastCall?.[0].data;
	};

	it("can change on an empty account", async () => {
		holds({ currency: "EUR" });
		renderForm();
		await waitFor(() => expect(currencyField().disabled).toBe(false));
		expect(await save()).toMatchObject({ id: 3, currency: "EUR" });
	});

	it("is fixed with amounts, says why, and is not in the save", async () => {
		holds({ currency: "EUR", trades: 3, deposits: 2 });
		renderForm();
		await screen.findByText(
			"This account has 3 trades and 2 deposits in EUR, so its currency is fixed. For another currency, make a new account.",
		);
		expect(currencyField().disabled).toBe(true);
		expect(await save()).not.toHaveProperty("currency");
	});

	it("is not in the save when the check fails", async () => {
		vi.mocked(getCurrencyUse).mockRejectedValue(new Error("Offline"));
		renderForm();
		await screen.findByText(/could not check if the currency can change/);
		expect(await save()).not.toHaveProperty("currency");
	});

	it("has no correction on a synced account in the currency of its broker", async () => {
		holds({
			currency: "EUR",
			trades: 3,
			broker: Broker.Exness,
			brokerCurrency: "EUR",
		});
		renderForm();
		await screen.findByText(/syncs with Exness in EUR/);
		expect(
			screen.queryByRole("button", { name: /Correct|Set back/ }),
		).toBeNull();
	});

	it("asks before it sets a synced account back, and names the amounts", async () => {
		holds({
			currency: "USD",
			trades: 3,
			deposits: 1,
			broker: Broker.Exness,
			brokerCurrency: "EUR",
		});
		renderForm();
		fireEvent.click(
			await screen.findByRole("button", { name: "Set back to EUR" }),
		);
		await screen.findByText(
			"The amounts are already in EUR. Change only the name of the currency for 3 trades and 1 deposit: $500.00 becomes €500.00.",
		);
		expect(updateAccount).not.toHaveBeenCalled();
		fireEvent.click(
			screen.getByRole("button", { name: "Change only the name" }),
		);
		await waitFor(() =>
			expect(updateAccount).toHaveBeenCalledExactlyOnceWith({
				data: { id: 3, currency: "EUR", isCurrencyRename: true },
			}),
		);
	});

	it("does not offer the correction when an amount was converted", async () => {
		holds({
			currency: "USD",
			trades: 3,
			broker: Broker.Exness,
			brokerCurrency: "EUR",
			calculatedTrades: 1,
		});
		renderForm();
		fireEvent.click(
			await screen.findByRole("button", { name: "Set back to EUR" }),
		);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"the result or the risk of 1 trade in USD",
		);
		expect(
			screen.getByRole<HTMLButtonElement>("button", {
				name: "Change only the name",
			}).disabled,
		).toBe(true);
	});
});
