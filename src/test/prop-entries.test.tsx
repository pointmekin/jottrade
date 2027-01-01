// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HiddenAmountsContext } from "@/hooks/use-money";
import { PropEntryKind } from "@/lib/prop-entry";

const mocks = vi.hoisted(() => ({
	getPropEntries: vi.fn(),
	addPropEntry: vi.fn(),
	updatePropEntry: vi.fn(),
	deletePropEntry: vi.fn(),
}));
const limits = vi.hoisted(() => ({ isSample: false, profitTarget: "4000" }));
const accounts = vi.hoisted(() => ({ current: [] as object[] }));
vi.mock("@/server/propEntryActions", () => mocks);
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ accounts: accounts.current }),
}));

const { PropEntries, AllPropTotals } = await import(
	"@/components/prop/prop-entries"
);
type Account = Parameters<typeof PropEntries>[0]["account"];
const ACCOUNT = { id: 2, currency: "USD", ...limits } as Account;

const entry = (
	id: number,
	kind: PropEntryKind,
	amount: number,
	change: object = {},
) => ({
	id,
	kind,
	amount,
	portfolioId: 2,
	currency: "USD",
	occurredOn: "2026-09-14",
	note: null,
	...change,
});

function renderParts(isHidden = false) {
	render(
		<QueryClientProvider
			client={
				new QueryClient({ defaultOptions: { queries: { retry: false } } })
			}
		>
			<HiddenAmountsContext value={isHidden}>
				<PropEntries account={ACCOUNT} />
				<AllPropTotals />
			</HiddenAmountsContext>
		</QueryClientProvider>,
	);
}

const figures = (label: string) =>
	within(screen.getAllByLabelText(label)[0])
		.getAllByRole("definition")
		.map((node) => node.textContent);
const type = (label: string, value: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	accounts.current = [];
});

describe("PropEntries", () => {
	it("shows the totals of this account, and the sign of each kind", async () => {
		mocks.getPropEntries.mockResolvedValue([
			entry(1, PropEntryKind.ChallengeFee, 300),
			entry(2, PropEntryKind.Payout, 500),
			entry(3, PropEntryKind.Payout, 9999, { portfolioId: 3 }),
		]);
		renderParts();
		await waitFor(() =>
			expect(figures("Totals in USD")).toEqual([
				"$300.00 USD",
				"$500.00 USD",
				"+$200.00 USD",
				"+66.7%",
			]),
		);
		expect(screen.getByText("-$300.00 USD")).toBeTruthy();
		expect(screen.getByText("+$500.00 USD")).toBeTruthy();
		expect(screen.queryByText(/9,999/)).toBeNull();
	});

	it("adds an entry one time, also after two fast submits", async () => {
		mocks.getPropEntries.mockResolvedValue([]);
		mocks.addPropEntry.mockResolvedValue({ id: 1 });
		renderParts();
		type("Date", "2026-09-01");
		const add = screen.getByRole("button", { name: "Add" });
		fireEvent.click(add);
		expect(screen.getByRole("alert").textContent).toBe(
			"Enter an amount above zero.",
		);
		expect(mocks.addPropEntry).not.toHaveBeenCalled();

		type("Amount", "99.5");
		fireEvent.click(add);
		fireEvent.click(add);
		await waitFor(() => expect(mocks.addPropEntry).toHaveBeenCalled());
		expect(mocks.addPropEntry).toHaveBeenCalledExactlyOnceWith({
			data: {
				kind: PropEntryKind.ChallengeFee,
				amount: 99.5,
				currency: "USD",
				occurredOn: "2026-09-01",
				note: "",
				portfolioId: 2,
			},
		});
		await waitFor(() =>
			expect(screen.getByLabelText<HTMLInputElement>("Amount").value).toBe(""),
		);
	});

	it("locks the fields until the list has the saved entry", async () => {
		mocks.getPropEntries.mockResolvedValueOnce([]);
		let answer = (_: object[]) => {};
		mocks.getPropEntries.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		mocks.addPropEntry.mockResolvedValue({ id: 1 });
		renderParts();
		await screen.findByText("No fees or payouts recorded.");
		type("Amount", "99");
		const isLocked = () => screen.getByLabelText("Amount").matches(":disabled");
		fireEvent.click(screen.getByRole("button", { name: "Add" }));
		await waitFor(() => expect(mocks.getPropEntries).toHaveBeenCalledTimes(2));
		expect(isLocked()).toBe(true);
		answer([entry(1, PropEntryKind.ChallengeFee, 99)]);
		await waitFor(() => expect(isLocked()).toBe(false));
		expect(screen.getByLabelText<HTMLInputElement>("Amount").value).toBe("");
		expect(screen.getAllByText("-$99.00 USD").length).toBeGreaterThan(0);
	});

	it("edits an entry with the focus on its amount", async () => {
		mocks.getPropEntries.mockResolvedValue([
			entry(7, PropEntryKind.Refund, 50, { currency: "EUR" }),
		]);
		mocks.updatePropEntry.mockResolvedValue({ id: 7 });
		renderParts();
		fireEvent.click(await screen.findByRole("button", { name: "Edit entry" }));
		const amount = screen.getByLabelText<HTMLInputElement>("Amount");
		expect(amount.value).toBe("50");
		expect(document.activeElement).toBe(amount);
		type("Amount", "60");
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(mocks.updatePropEntry).toHaveBeenCalledOnce());
		expect(mocks.updatePropEntry.mock.calls[0][0].data).toMatchObject({
			id: 7,
			kind: PropEntryKind.Refund,
			amount: 60,
			currency: "EUR",
		});
	});

	it("keeps the edit of another entry when an earlier save answers late", async () => {
		mocks.getPropEntries.mockResolvedValue([
			entry(7, PropEntryKind.Refund, 50),
			entry(8, PropEntryKind.Payout, 90),
		]);
		let answer = (_: object) => {};
		mocks.updatePropEntry.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		renderParts();
		const edits = await screen.findAllByRole("button", { name: "Edit entry" });
		fireEvent.click(edits[0]);
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(mocks.updatePropEntry).toHaveBeenCalledOnce());
		fireEvent.click(edits[1]);
		type("Amount", "95");
		answer({ id: 7 });
		await waitFor(() => expect(mocks.getPropEntries).toHaveBeenCalledTimes(2));
		expect(screen.getByLabelText<HTMLInputElement>("Amount").value).toBe("95");
	});

	it("hides the amounts, and keeps the sign and the percent", async () => {
		mocks.getPropEntries.mockResolvedValue([
			entry(1, PropEntryKind.ChallengeFee, 300),
			entry(2, PropEntryKind.Payout, 500),
		]);
		renderParts(true);
		await waitFor(() =>
			expect(figures("Totals in USD")).toEqual([
				"•••• USD",
				"•••• USD",
				"+•••• USD",
				"+66.7%",
			]),
		);
		expect(document.body.textContent).not.toMatch(/300|500|200/);
	});

	it("says that the list did not load", async () => {
		mocks.getPropEntries.mockRejectedValue(new Error("offline"));
		renderParts();
		expect((await screen.findByRole("alert")).textContent).toContain(
			"did not load",
		);
		expect(screen.queryByText("No fees or payouts recorded.")).toBeNull();
	});
});

describe("AllPropTotals", () => {
	const region = "Fees and payouts of all prop accounts";

	it("adds the prop accounts by currency, without an account that has no limits", async () => {
		accounts.current = [
			ACCOUNT,
			// The money of a challenge that is over was really paid.
			{ ...ACCOUNT, id: 3, archivedAt: "2026-09-20T00:00:00Z" },
			{ id: 4, isSample: false, profitTarget: null },
		];
		mocks.getPropEntries.mockResolvedValue([
			entry(1, PropEntryKind.ChallengeFee, 300),
			entry(2, PropEntryKind.Payout, 500, { portfolioId: 3 }),
			entry(3, PropEntryKind.Payout, 80, { portfolioId: 3, currency: "EUR" }),
			entry(4, PropEntryKind.ChallengeFee, 7777, { portfolioId: 4 }),
		]);
		renderParts();
		const all = await screen.findByRole("region", { name: region });
		expect(all.textContent).toContain("2 accounts");
		expect(
			within(all)
				.getAllByRole("definition")
				.map((node) => node.textContent),
		).toEqual([
			"€0.00 EUR",
			"€80.00 EUR",
			"+€80.00 EUR",
			"Not available",
			"$300.00 USD",
			"$500.00 USD",
			"+$200.00 USD",
			"+66.7%",
		]);
	});

	it("stays away while only one account has entries", async () => {
		accounts.current = [ACCOUNT, { ...ACCOUNT, id: 3 }];
		mocks.getPropEntries.mockResolvedValue([
			entry(1, PropEntryKind.ChallengeFee, 300),
		]);
		renderParts();
		await screen.findAllByText("-$300.00 USD");
		expect(screen.queryByRole("region", { name: region })).toBeNull();
	});
});
