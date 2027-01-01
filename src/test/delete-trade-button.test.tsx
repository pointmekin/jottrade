// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteTradeButton } from "@/components/journal/delete-trade-button";
import { Toaster } from "@/components/ui/sonner";
import { TradeSide } from "@/lib/trade";
import { deleteTrade } from "@/server/tradeActions";
import { restoreDeletedTrade } from "@/server/tradeBinActions";

vi.mock("@/server/tradeActions", () => ({ deleteTrade: vi.fn() }));
vi.mock("@/server/tradeBinActions", () => ({
	restoreDeletedTrade: vi.fn(),
	deleteTradeForGood: vi.fn(),
	getDeletedTrades: vi.fn(),
}));
vi.mock("@/components/theme-provider", () => ({
	useTheme: () => ({ theme: "light" }),
}));

const trade = { id: 42, symbol: "AAPL", side: TradeSide.Long };
const DELETED = "AAPL long trade deleted";

/** The button goes away with the page of the trade, as in the app. */
function renderButton() {
	const queryClient = new QueryClient();
	const invalidate = vi
		.spyOn(queryClient, "invalidateQueries")
		.mockResolvedValue(undefined);
	const onDeleted = vi.fn();
	const tree = (isOpen: boolean) => (
		<QueryClientProvider client={queryClient}>
			{isOpen && <DeleteTradeButton trade={trade} onDeleted={onDeleted} />}
			<Toaster />
		</QueryClientProvider>
	);
	const { rerender } = render(tree(true));
	onDeleted.mockImplementation(() => rerender(tree(false)));
	return { onDeleted, invalidate };
}
const press = (detail = 1) =>
	fireEvent.click(screen.getByRole("button", { name: "Delete trade" }), {
		detail,
	});

beforeEach(() => {
	vi.stubGlobal("matchMedia", () => ({
		matches: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	}));
	vi.mocked(deleteTrade).mockResolvedValue({ success: true } as never);
	vi.mocked(restoreDeletedTrade).mockResolvedValue({ success: true } as never);
});
afterEach(() => {
	act(() => void toast.dismiss());
	cleanup();
	vi.clearAllMocks();
	vi.unstubAllGlobals();
});

describe("DeleteTradeButton", () => {
	it("deletes with one press, refreshes dependent data, and closes the page", async () => {
		const { onDeleted, invalidate } = renderButton();
		press();

		await waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
		expect(deleteTrade).toHaveBeenCalledWith({ data: { id: trade.id } });
		expect(screen.queryByRole("alertdialog")).toBeNull();
		expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toEqual(
			[
				["review-period"],
				["review-list"],
				["review-queue"],
				["trade-review-annotation"],
				["import-batches"],
				["import-batch"],
				["import-undo"],
				["broker-connections"],
				["open-position"],
				["trades"],
				["trade-counts"],
				["deleted-trades"],
				["find-trades"],
				["trade"],
				["similar-trades"],
				["trade-candles"],
				["position-executions"],
				["group-suggestions"],
				["calendar"],
				["calendar-rule-breaks"],
				["calendar-weekend"],
				["daily-results"],
				["analytics"],
				["advanced-analytics"],
				["performance-insights"],
				["habit-insights"],
				["strategy-performance"],
				["playbook-check"],
				["rule-context"],
				["open-risk"],
				["home-today"],
				["home-trades"],
				["challenge"],
				["challenge-start"],
				["rule-compliance"],
				["rule-insights"],
				["accounts"],
				["currency-use"],
				["onboarding"],
			],
		);
	});

	it("restores with Undo after its page is closed, and refreshes again", async () => {
		const { invalidate } = renderButton();
		press();
		const undo = await screen.findByRole("button", { name: "Undo" });
		const refreshed = invalidate.mock.calls.length;
		fireEvent.click(undo);

		expect(await screen.findByText("AAPL long trade restored")).toBeTruthy();
		expect(restoreDeletedTrade).toHaveBeenCalledExactlyOnceWith({
			data: { id: trade.id },
		});
		expect(invalidate.mock.calls).toHaveLength(refreshed * 2);
	});

	it("moves the focus to Undo only after a delete with the keyboard", async () => {
		renderButton();
		press(0);
		const undo = await screen.findByRole("button", { name: "Undo" });
		await waitFor(() => expect(document.activeElement).toBe(undo));
	});

	it("leaves the focus after a delete with the pointer, and announces the message", async () => {
		renderButton();
		press();
		const message = await screen.findByText(DELETED);
		expect(message.closest("[aria-live=polite]")).toBeTruthy();
		expect(document.activeElement).toBe(document.body);
	});

	it("says that the trade is still in the list when Undo fails", async () => {
		vi.mocked(restoreDeletedTrade).mockRejectedValue(new Error("No network."));
		renderButton();
		press();
		fireEvent.click(await screen.findByRole("button", { name: "Undo" }));

		expect(
			await screen.findByText("AAPL long trade was not restored"),
		).toBeTruthy();
		expect(screen.getByText(/No network\..*Deleted trades/)).toBeTruthy();
	});

	it("sends one delete while the first one runs", async () => {
		let finish: ((value: never) => void) | undefined;
		vi.mocked(deleteTrade).mockImplementation(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}) as never,
		);
		renderButton();
		press();
		const busy = await screen.findByRole("button", { name: "Deleting…" });
		fireEvent.click(busy);
		expect(deleteTrade).toHaveBeenCalledOnce();
		await act(async () => finish?.({ success: true } as never));
	});

	it("shows why a trade was not deleted, and stays on the page", async () => {
		vi.mocked(deleteTrade).mockRejectedValue(
			new Error("This trade is part of a saved review."),
		);
		const { onDeleted } = renderButton();
		press();

		expect((await screen.findByRole("alert")).textContent).toContain(
			"part of a saved review",
		);
		expect(onDeleted).not.toHaveBeenCalled();
		expect(screen.queryByText(DELETED)).toBeNull();
	});
});
