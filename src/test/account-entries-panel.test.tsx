// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountEntriesView, AccountEntryKind } from "@/lib/account-entry";

const mocks = vi.hoisted(() => ({
	getCashFlows: vi.fn(),
	addCashFlow: vi.fn(),
	updateCashFlow: vi.fn(),
	deleteCashFlow: vi.fn(),
}));
const euro = vi.hoisted(() => ({ id: 2, name: "Euro", currency: "EUR" }));

vi.mock("@/hooks/use-day-clock", () => ({
	useDayClock: () => ({ timeZone: "Asia/Bangkok", dayEndsAt: 5 }),
}));
vi.mock("@/server/cashFlowActions", () => mocks);
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		activeAccount: { id: 1, name: "Main", currency: "USD" },
	}),
}));

const { AccountEntriesPanel } = await import(
	"@/components/journal/AccountEntriesPanel"
);

type Account = Parameters<typeof AccountEntriesPanel>[0]["account"];

function renderPanel(mode: AccountEntriesView, account?: object) {
	render(
		<QueryClientProvider
			client={
				new QueryClient({ defaultOptions: { queries: { retry: false } } })
			}
		>
			<AccountEntriesPanel mode={mode} account={account as Account} />
		</QueryClientProvider>,
	);
}

const entry = (id: number, kind: AccountEntryKind, amount: number) => ({
	id,
	kind,
	amount,
	occurredAt: "2026-09-14T21:00:00.000Z",
	note: null,
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("AccountEntriesPanel", () => {
	it("reads, shows and adds the entries of the given account in its own currency", async () => {
		mocks.getCashFlows.mockResolvedValue([
			entry(1, AccountEntryKind.Deposit, 500),
			entry(2, AccountEntryKind.Withdrawal, -100),
			entry(3, AccountEntryKind.Adjustment, -4.5),
		]);
		mocks.addCashFlow.mockResolvedValue({ id: 4 });
		renderPanel(AccountEntriesView.Funding, euro);

		expect(await screen.findByText(/^Net funded €400\.00/)).toBeTruthy();
		expect(screen.getAllByRole("listitem")).toHaveLength(2);
		expect(mocks.getCashFlows).toHaveBeenCalledWith({
			data: { portfolioId: 2 },
		});

		fireEvent.change(screen.getByLabelText("Amount (EUR)"), {
			target: { value: "50" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Add" }));
		await waitFor(() =>
			expect(mocks.addCashFlow).toHaveBeenCalledWith({
				data: expect.objectContaining({ portfolioId: 2, amount: 50 }),
			}),
		);
	});

	it("asks before it deletes an entry", async () => {
		mocks.getCashFlows.mockResolvedValue([
			entry(1, AccountEntryKind.Deposit, 500),
		]);
		mocks.deleteCashFlow.mockResolvedValue({ success: true });
		renderPanel(AccountEntriesView.Funding, euro);

		fireEvent.click(
			await screen.findByRole("button", { name: "Delete entry" }),
		);
		expect(
			screen.getByRole("alertdialog", { name: "Delete this deposit?" }),
		).toHaveProperty("textContent", expect.stringContaining("€500.00"));
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(mocks.deleteCashFlow).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole("button", { name: "Delete entry" }));
		fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));
		await waitFor(() => expect(mocks.deleteCashFlow).toHaveBeenCalledTimes(1));
	});

	it("uses the active account without an account, and does not call a failed load empty", async () => {
		mocks.getCashFlows.mockRejectedValueOnce(new Error("offline"));
		mocks.getCashFlows.mockResolvedValue([]);
		renderPanel(AccountEntriesView.Adjustments);

		expect((await screen.findByRole("alert")).textContent).toContain(
			"The entries did not load.",
		);
		expect(screen.queryByText(/No adjustments recorded/)).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(await screen.findByText("No adjustments recorded.")).toBeTruthy();
		expect(mocks.getCashFlows).toHaveBeenLastCalledWith({
			data: { portfolioId: 1 },
		});
	});
});
