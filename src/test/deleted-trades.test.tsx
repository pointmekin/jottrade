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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeletedTrades } from "@/components/settings/deleted-trades";
import { TradeSide } from "@/lib/trade";
import { type DeletedTrade, daysLeftText } from "@/lib/trade-bin";
import {
	deleteTradeForGood,
	getDeletedTrades,
	restoreDeletedTrade,
} from "@/server/tradeBinActions";

vi.mock("@/server/tradeBinActions", () => ({
	restoreDeletedTrade: vi.fn(),
	deleteTradeForGood: vi.fn(),
	getDeletedTrades: vi.fn(),
}));
vi.mock("@/hooks/use-day-clock", () => ({
	useClockOf: () => () => ({ timeZone: "UTC", dayEndsAt: 0 }),
}));

const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
const trade: DeletedTrade = {
	id: 42,
	symbol: "AAPL",
	side: TradeSide.Long,
	entryDate: new Date("2025-01-03T16:30:00Z"),
	netPnl: "-12.5",
	portfolioId: 1,
	accountName: "Main USD",
	currency: "USD",
	deletedAt: ago(2),
};

const renderList = () =>
	render(
		<QueryClientProvider
			client={
				new QueryClient({ defaultOptions: { queries: { retry: false } } })
			}
		>
			<DeletedTrades />
		</QueryClientProvider>,
	);

beforeEach(() => {
	vi.mocked(getDeletedTrades).mockResolvedValue([trade] as never);
	vi.mocked(restoreDeletedTrade).mockResolvedValue({ success: true } as never);
	vi.mocked(deleteTradeForGood).mockResolvedValue({ success: true } as never);
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("DeletedTrades", () => {
	it("shows what the trade is and when it goes away", async () => {
		renderList();
		const row = await screen.findByRole("listitem");
		expect(row.textContent).toContain("AAPL Long");
		expect(row.textContent).toContain("12.50");
		expect(row.textContent).toContain("Jan 3, 2025, Main USD");
		expect(row.textContent).toMatch(/Goes away in 28 days/);
	});

	it("restores without a question", async () => {
		renderList();
		fireEvent.click(
			await screen.findByRole("button", { name: "Restore: AAPL long trade" }),
		);
		await waitFor(() =>
			expect(restoreDeletedTrade).toHaveBeenCalledWith({ data: { id: 42 } }),
		);
	});

	it("asks before it deletes for good", async () => {
		renderList();
		const button = await screen.findByRole("button", {
			name: "Delete now: AAPL long trade",
		});
		fireEvent.click(button);
		const dialog = await screen.findByRole("alertdialog");
		expect(dialog.textContent).toContain("You cannot undo this");
		expect(deleteTradeForGood).not.toHaveBeenCalled();

		fireEvent.click(
			within(dialog).getByRole("button", { name: "Delete for good" }),
		);
		await waitFor(() =>
			expect(deleteTradeForGood).toHaveBeenCalledWith({ data: { id: 42 } }),
		);
	});

	it("says that the bin is empty, or that it did not load", async () => {
		vi.mocked(getDeletedTrades).mockResolvedValue([] as never);
		renderList();
		expect(await screen.findByText("No deleted trades.")).toBeTruthy();
		cleanup();

		vi.mocked(getDeletedTrades).mockRejectedValue(new Error("offline"));
		renderList();
		expect((await screen.findByRole("alert")).textContent).toContain(
			"did not load",
		);
	});
});

describe("the days that are left", () => {
	const now = new Date("2026-10-01T00:00:00Z");
	const deleted = (days: number) => new Date(now.getTime() - days * DAY_MS);
	it.each([
		[0, "Goes away in 30 days"],
		[28.6, "Goes away in 1 day"],
		[29.6, "Goes away today"],
		[31, "Goes away today"],
	])("after %s days: %s", (days, text) => {
		expect(daysLeftText(deleted(days), now)).toBe(text);
	});
});
