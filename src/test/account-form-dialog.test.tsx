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
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountFormDialog } from "@/components/account/account-form-dialog";
import { AccountKind } from "@/lib/account";
import { updateAccount } from "@/server/portfolioActions";

vi.mock("@/server/portfolioActions", () => ({
	createAccount: vi.fn(),
	updateAccount: vi.fn(),
}));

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
