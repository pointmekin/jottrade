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
import { TradeRating } from "@/components/journal/trade-rating";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import { saveExecutionRating } from "@/server/tradeReviewActions";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/server/tradeReviewActions", () => ({
	saveExecutionRating: vi.fn(),
	saveTradeMistake: vi.fn(),
}));

const trade: Trade = {
	id: 1,
	symbol: "EURUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date("2026-10-01T10:00:00Z"),
	exitDate: new Date("2026-10-01T12:00:00Z"),
	entryPrice: "1.10",
	exitPrice: "1.12",
	quantity: "1",
	netPnl: "100",
	returnPercent: null,
};
const show = (executionRating: number | null) =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			<TradeRating trade={{ ...trade, executionRating }} />
		</QueryClientProvider>,
	);
const pressed = () =>
	screen
		.queryAllByRole("button", { pressed: true })
		.map((button) => button.textContent);

afterEach(() => {
	cleanup();
	vi.mocked(saveExecutionRating).mockReset();
});

describe("the rating of the execution", () => {
	it("shows no number for a trade without a rating, and shows a zero as a rating", () => {
		show(null);
		expect(pressed()).toEqual([]);
		cleanup();
		show(0);
		expect(pressed()).toEqual(["0"]);
	});

	it("saves a number, and shows it before the server answers", async () => {
		vi.mocked(saveExecutionRating).mockReturnValue(new Promise(() => {}));
		show(null);
		fireEvent.click(screen.getByRole("button", { name: "7" }));
		await waitFor(() => expect(pressed()).toEqual(["7"]));
		expect(saveExecutionRating).toHaveBeenCalledWith({
			data: { id: 1, rating: 7 },
		});
	});

	it("takes the rating away when the same number is pressed again", async () => {
		vi.mocked(saveExecutionRating).mockResolvedValue({
			isRatedAfterExit: null,
		});
		show(0);
		fireEvent.click(screen.getByRole("button", { name: "0" }));
		await waitFor(() =>
			expect(saveExecutionRating).toHaveBeenCalledWith({
				data: { id: 1, rating: null },
			}),
		);
	});

	it("goes back to the saved number and says so when a save fails", async () => {
		vi.mocked(saveExecutionRating).mockRejectedValue(new Error("No server."));
		show(4);
		fireEvent.click(screen.getByRole("button", { name: "9" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"The rating was not saved. No server.",
		);
		expect(pressed()).toEqual(["4"]);
	});
});
