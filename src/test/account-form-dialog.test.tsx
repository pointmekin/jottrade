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
import {
	FIXED_LIMIT,
	OverallLimitKind,
	OverallLimitStop,
} from "@/lib/overall-limit";
import { type BreakevenSetting, BreakevenUnit } from "@/lib/trade-outcome";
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
	hasBreakevenAmount: false,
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
		archivedAt: null,
		reviewTimezone: null,
		dayEndsAt: 0,
		weekStartsOn: 1,
		tradeCount: 0,
		balance: 0,
		startingBalance: null,
		overallLossLimit: null,
		profitTarget: null,
		...FIXED_LIMIT,
		breakevenWithin: null,
		breakevenUnit: BreakevenUnit.Amount,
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

describe("an overall limit that moves", () => {
	const account = {
		id: 3,
		name: "Funded",
		description: null,
		kind: AccountKind.Real,
		currency: "USD",
		isDefault: false,
		isSample: false,
		archivedAt: null,
		reviewTimezone: "Asia/Bangkok",
		dayEndsAt: 5,
		weekStartsOn: 1,
		tradeCount: 0,
		balance: 0,
		startingBalance: "50000",
		overallLossLimit: "",
		profitTarget: null,
		...FIXED_LIMIT,
		breakevenWithin: null,
		breakevenUnit: BreakevenUnit.Amount,
	};
	const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
	const write = (name: string, value: string) =>
		fireEvent.change(field(name), { target: { value } });
	const save = () =>
		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

	it("asks where it stops, and saves only then", async () => {
		vi.mocked(updateAccount).mockClear();
		render(
			<QueryClientProvider client={new QueryClient()}>
				<AccountFormDialog open onOpenChange={() => {}} account={account} />
			</QueryClientProvider>,
		);
		expect(screen.queryByLabelText("The overall limit")).toBeNull();
		write("Overall loss limit", "2000");
		expect(field("The overall limit").value).toBe(OverallLimitKind.Fixed);
		expect(screen.queryByLabelText("Where it stops moving")).toBeNull();
		write("The overall limit", OverallLimitKind.Trailing);
		expect(screen.getByText(/at 05:00 Asia\/Bangkok/).textContent).toContain(
			"A firm that follows open profit can be stricter.",
		);
		save();
		await screen.findByText("Choose where the limit stops.");
		write("Where it stops moving", OverallLimitStop.Balance);
		write("Balance where it stops", "48000");
		save();
		await screen.findByText(/above the starting balance minus the limit/);
		expect(updateAccount).not.toHaveBeenCalled();
		write("Balance where it stops", "50100");
		save();
		await waitFor(() =>
			expect(vi.mocked(updateAccount).mock.lastCall?.[0].data).toMatchObject({
				overallLimitKind: OverallLimitKind.Trailing,
				overallLimitStop: OverallLimitStop.Balance,
				overallLimitStopBalance: "50100",
				timeZone: "Asia/Bangkok",
			}),
		);
	});

	it("does not send a stop balance that is no longer on the screen", async () => {
		vi.mocked(updateAccount).mockClear();
		render(
			<QueryClientProvider client={new QueryClient()}>
				<AccountFormDialog open onOpenChange={() => {}} account={account} />
			</QueryClientProvider>,
		);
		write("Overall loss limit", "2000");
		write("The overall limit", OverallLimitKind.Trailing);
		write("Where it stops moving", OverallLimitStop.Balance);
		write("Balance where it stops", "50,100");
		write("Where it stops moving", OverallLimitStop.Never);
		save();
		await waitFor(() =>
			expect(vi.mocked(updateAccount).mock.lastCall?.[0].data).toMatchObject({
				overallLimitKind: OverallLimitKind.Trailing,
				overallLimitStop: OverallLimitStop.Never,
				overallLimitStopBalance: null,
			}),
		);
	});
});

describe("breakeven trades", () => {
	const SENTENCE = "Count as breakeven when the result before fees is within";
	const account = {
		id: 3,
		name: "Main",
		description: null,
		kind: AccountKind.Real,
		currency: "EUR",
		isDefault: false,
		isSample: false,
		archivedAt: null,
		reviewTimezone: null,
		dayEndsAt: 0,
		weekStartsOn: 1,
		tradeCount: 3,
		balance: 0,
		startingBalance: null,
		overallLossLimit: null,
		profitTarget: null,
		...FIXED_LIMIT,
		breakevenWithin: null,
		breakevenUnit: BreakevenUnit.Amount,
	};
	const renderForm = (setting: Partial<BreakevenSetting> = {}) =>
		render(
			<QueryClientProvider client={new QueryClient()}>
				<AccountFormDialog
					open
					onOpenChange={() => {}}
					account={{ ...account, ...setting }}
				/>
			</QueryClientProvider>,
		);
	const range = () => screen.getByLabelText<HTMLInputElement>(SENTENCE);
	const unit = () =>
		screen.getByLabelText<HTMLSelectElement>("Unit of the breakeven range");
	const save = () =>
		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

	it("are off and closed for an account without a range", async () => {
		renderForm();
		expect(range().closest("details")?.open).toBe(false);
		expect(range().value).toBe("");
		expect(unit().selectedOptions[0].text).toBe("EUR");
		save();
		await waitFor(() =>
			expect(vi.mocked(updateAccount).mock.lastCall?.[0].data).toMatchObject({
				breakevenWithin: "",
				breakevenUnit: BreakevenUnit.Amount,
			}),
		);
	});

	it("save a part of R, and say what a trade without a risk does", async () => {
		renderForm({ breakevenWithin: "5" });
		expect(range().closest("details")?.open).toBe(true);
		expect(screen.queryByText(/without a known risk/)).toBeNull();
		fireEvent.change(range(), { target: { value: "0.1" } });
		fireEvent.change(unit(), { target: { value: BreakevenUnit.R } });
		expect(screen.getByText(/without a known risk/)).toBeTruthy();
		save();
		await waitFor(() =>
			expect(vi.mocked(updateAccount).mock.lastCall?.[0].data).toMatchObject({
				breakevenWithin: "0.1",
				breakevenUnit: BreakevenUnit.R,
			}),
		);
	});

	it("refuse a negative range", async () => {
		renderForm({ breakevenWithin: "5" });
		fireEvent.change(range(), { target: { value: "-5" } });
		save();
		await screen.findByText("Enter zero or a positive decimal number.");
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
		archivedAt: null,
		reviewTimezone: null,
		dayEndsAt: 0,
		weekStartsOn: 1,
		tradeCount: 3,
		balance: 0,
		startingBalance: null,
		overallLossLimit: null,
		profitTarget: null,
		...FIXED_LIMIT,
		breakevenWithin: null,
		breakevenUnit: BreakevenUnit.Amount,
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
