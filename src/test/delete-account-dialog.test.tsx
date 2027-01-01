// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeleteAccountDialog } from "@/components/account/delete-account-dialog";
import { FIXED_LIMIT } from "@/lib/overall-limit";
import { deleteAccount } from "@/server/portfolioActions";

const state = vi.hoisted(() => ({
	activeAccountId: 1,
	clearActiveAccount: vi.fn(),
}));

vi.mock("@/server/portfolioActions", () => ({
	deleteAccount: vi.fn(),
}));

const propEntries = vi.hoisted(() => ({ current: [] as object[] }));
vi.mock("@/server/propEntryActions", () => ({
	getPropEntries: async () => propEntries.current,
}));

// The real client asks a server for the session, and its answer comes after the test ends.
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: null }) },
}));

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		activeAccount: {
			id: state.activeAccountId,
			name: "Main account",
			description: null,
			kind: "REAL",
			currency: "USD",
			isDefault: true,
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
			breakevenUnit: "AMOUNT" as const,
		},
		clearActiveAccount: state.clearActiveAccount,
		setActiveAccount: vi.fn(),
		accounts: [],
		isLoading: false,
		isError: false,
	}),
}));

const account = {
	id: 7,
	name: "Exness Demo",
	description: "Practice account",
	kind: "DEMO" as const,
	currency: "USD",
	isDefault: false,
	isSample: false,
	archivedAt: null,
	reviewTimezone: null,
	dayEndsAt: 0,
	weekStartsOn: 1,
	tradeCount: 12,
	balance: 0,
	startingBalance: null,
	overallLossLimit: null,
	profitTarget: null,
	...FIXED_LIMIT,
	breakevenWithin: null,
	breakevenUnit: "AMOUNT" as const,
};

function renderDialog(onOpenChange = vi.fn()) {
	const queryClient = new QueryClient({
		defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
	});
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
	);
	render(
		<DeleteAccountDialog account={account} onOpenChange={onOpenChange} />,
		{
			wrapper,
		},
	);
	return { onOpenChange, queryClient };
}

function typeConfirmation(value: string) {
	fireEvent.change(screen.getByLabelText(/type/i), {
		target: { value },
	});
}

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	state.activeAccountId = 1;
	propEntries.current = [];
});

describe("DeleteAccountDialog", () => {
	it("keeps deletion disabled until the exact account name is typed", () => {
		renderDialog();

		const confirm = screen.getByRole("button", {
			name: "Delete permanently",
		});
		expect(confirm.hasAttribute("disabled")).toBe(true);

		typeConfirmation("exness demo");
		expect(confirm.hasAttribute("disabled")).toBe(true);

		typeConfirmation("Exness Demo");
		expect(confirm.hasAttribute("disabled")).toBe(false);
	});

	it("offers the archive first, and deletes nothing", () => {
		const onArchiveInstead = vi.fn();
		render(
			<QueryClientProvider client={new QueryClient()}>
				<DeleteAccountDialog
					account={account}
					onOpenChange={vi.fn()}
					onArchiveInstead={onArchiveInstead}
				/>
			</QueryClientProvider>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Archive instead" }));
		expect(onArchiveInstead).toHaveBeenCalledOnce();
		expect(deleteAccount).not.toHaveBeenCalled();
	});

	it("does not offer the archive when the account cannot go there", () => {
		renderDialog();
		expect(
			screen.queryByRole("button", { name: "Archive instead" }),
		).toBeNull();
	});

	it("names the fees and payouts that go with the account", async () => {
		propEntries.current = [
			{ id: 1, portfolioId: 7 },
			{ id: 2, portfolioId: 7 },
			{ id: 3, portfolioId: 8 },
		];
		renderDialog();

		await waitFor(() =>
			expect(screen.getByRole("alertdialog").textContent).toContain(
				"Its trades in “Deleted trades” and its 2 entries in “Fees and payouts” go too.",
			),
		);
	});

	it("sends the typed confirmation on delete", async () => {
		vi.mocked(deleteAccount).mockResolvedValue({ success: true } as never);
		const onOpenChange = vi.fn();
		renderDialog(onOpenChange);

		typeConfirmation("Exness Demo");
		fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));

		await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
		expect(deleteAccount).toHaveBeenCalledOnce();
		expect(deleteAccount).toHaveBeenCalledWith({
			data: { id: 7, confirmName: "Exness Demo" },
		});
	});

	it("clears the active account when the active account was deleted", async () => {
		vi.mocked(deleteAccount).mockResolvedValue({ success: true } as never);
		state.activeAccountId = 7;
		const onOpenChange = vi.fn();
		renderDialog(onOpenChange);

		typeConfirmation("Exness Demo");
		fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));

		await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
		expect(state.clearActiveAccount).toHaveBeenCalledOnce();
	});

	it("keeps the active account when another account was deleted", async () => {
		vi.mocked(deleteAccount).mockResolvedValue({ success: true } as never);
		const queryClient = new QueryClient({
			defaultOptions: {
				mutations: { retry: false },
				queries: { retry: false },
			},
		});
		const invalidate = vi
			.spyOn(queryClient, "invalidateQueries")
			.mockResolvedValue(undefined);
		const wrapper = ({ children }: { children: ReactNode }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		);
		const onOpenChange = vi.fn();
		render(
			<DeleteAccountDialog account={account} onOpenChange={onOpenChange} />,
			{ wrapper },
		);

		typeConfirmation("Exness Demo");
		fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }));

		await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
		expect(state.clearActiveAccount).not.toHaveBeenCalled();
		const invalidatedKeys = invalidate.mock.calls.map(
			([filters]) => filters?.queryKey,
		);
		expect(invalidatedKeys).toContainEqual(["accounts"]);
		expect(invalidatedKeys).toContainEqual(["trades"]);
		expect(invalidatedKeys).toContainEqual(["strategy-performance"]);
	});

	it("returns focus to the opener on close", async () => {
		function Harness() {
			const [selected, setSelected] = useState<typeof account | null>(null);
			return (
				<>
					<button type="button" onClick={() => setSelected(account)}>
						Open
					</button>
					<DeleteAccountDialog
						account={selected}
						onOpenChange={(next) => {
							if (!next) setSelected(null);
						}}
					/>
				</>
			);
		}
		render(
			<QueryClientProvider client={new QueryClient()}>
				<Harness />
			</QueryClientProvider>,
		);
		const opener = screen.getByRole("button", { name: "Open" });
		opener.focus();
		fireEvent.click(opener);
		await waitFor(() =>
			expect(document.activeElement).toBe(screen.getByLabelText(/type/i)),
		);

		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

		await waitFor(() => expect(document.activeElement).toBe(opener));
	});
});
