// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
} from "@testing-library/react";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { FoundTrades } from "@/lib/find-trades";
import { TradeStatus } from "@/lib/trade";
import {
	chosenRow,
	foundTrade,
	NOTHING_FOUND,
	openPalette,
	press,
	stubListLayout,
	type,
} from "./find-panel-fixture";

const mocks = vi.hoisted(() => ({
	navigate: vi.fn(),
	extract: vi.fn(),
	find: vi.fn(),
	account: { id: 7, name: "Main", currency: "USD" } as object | undefined,
	isLoading: false,
}));
vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => mocks.navigate,
}));
vi.mock("@/components/theme-provider", () => ({
	useTheme: () => ({ setTheme: vi.fn() }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		accounts: [mocks.account].filter(Boolean),
		activeAccount: mocks.account,
		scopeId: (mocks.account as { id: number } | undefined)?.id,
		isLoading: mocks.isLoading,
	}),
}));
vi.mock("@/server/commandIntentActions", () => ({
	extractCommandIntent: mocks.extract,
}));
vi.mock("@/server/setupActions", () => ({ getServerSetup: vi.fn() }));
vi.mock("@/server/findActions", () => ({ findTrades: mocks.find }));
vi.mock("@/components/command-palette/command-preview", () => ({
	CommandPreview: () => <div>Review before saving</div>,
}));

const GOLD: FoundTrades = {
	trades: [
		foundTrade({ id: 9, status: TradeStatus.Open, netPnl: null }),
		foundTrade({ id: 8 }),
	],
	symbols: [{ symbol: "XAUUSD", count: 112 }],
	hasMore: true,
};
const TRADE_9 = { to: "/trades/$tradeId", params: { tradeId: "9" } };
const form = () => screen.queryByText("Review before saving");
const rows = () => screen.getAllByRole("option").map((row) => row.textContent);

beforeAll(stubListLayout);
beforeEach(() => {
	mocks.find.mockResolvedValue(NOTHING_FOUND);
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	mocks.isLoading = false;
	mocks.account = { id: 7, name: "Main", currency: "USD" };
});

describe("finding trades", () => {
	it("lists open trades, closed trades, the full set, then pages, with the first one chosen", async () => {
		mocks.find.mockResolvedValue(GOLD);
		openPalette("tr");
		await waitFor(() => expect(chosenRow()).toMatch(/^Open/));
		const list = rows();
		expect(list[1]).toMatch(/^Feb 1/);
		expect(list[2]).toBe("All 112 XAUUSD trades");
		expect(list[3]).toBe("Go to Trades");
		expect(mocks.find).toHaveBeenCalledWith(
			expect.objectContaining({ data: { portfolioId: 7, text: "tr" } }),
		);

		press("Enter");
		expect(mocks.navigate).toHaveBeenCalledWith(TRADE_9);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("moves with the arrow keys and closes with Escape", async () => {
		mocks.find.mockResolvedValue(GOLD);
		openPalette("xau");
		await waitFor(() => expect(chosenRow()).toMatch(/^Open/));
		press("ArrowDown");
		press("ArrowDown");
		expect(chosenRow()).toBe("All 112 XAUUSD trades");
		press("ArrowUp");
		expect(chosenRow()).toMatch(/^Feb 1/);
		press("Escape");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(mocks.navigate).not.toHaveBeenCalled();
	});

	it("opens the full set for all time and with no other filter", async () => {
		mocks.find.mockResolvedValue(GOLD);
		openPalette("xau");
		fireEvent.click(await screen.findByText("All 112 XAUUSD trades"));
		const { to, search } = mocks.navigate.mock.calls[0][0];
		expect(to).toBe("/trades");
		expect(search).toMatchObject({
			symbol: "XAUUSD",
			symbolMatch: "exact",
			period: "all",
		});
		for (const key of ["side", "status", "tags", "dateFrom", "savedView"]) {
			expect(search).toHaveProperty(key, undefined);
		}
	});

	it("never shows an old answer after a newer one", async () => {
		const answers = new Map<string, (found: FoundTrades) => void>();
		mocks.find.mockImplementation(
			({ data }: { data: { text: string } }) =>
				new Promise((resolve) => answers.set(data.text, resolve)),
		);
		openPalette("xa");
		await waitFor(() => expect(answers.has("xa")).toBe(true));
		type("eur");
		await waitFor(() => expect(answers.has("eur")).toBe(true));
		await act(async () =>
			answers.get("eur")?.({
				...NOTHING_FOUND,
				trades: [foundTrade({ id: 3, symbol: "EURUSD" })],
			}),
		);
		await waitFor(() => expect(chosenRow()).toMatch(/EURUSD/));
		await act(async () => answers.get("xa")?.(GOLD));
		expect(screen.queryByText("XAUUSD")).toBeNull();
		expect(chosenRow()).toMatch(/EURUSD/);
	});

	it("keeps the rows of the text before in place, but does not open them", async () => {
		mocks.find.mockResolvedValueOnce(GOLD);
		openPalette("xau");
		await waitFor(() => expect(chosenRow()).toMatch(/^Open/));
		mocks.find.mockReturnValue(new Promise(() => {}));
		type("xaux");
		expect(chosenRow()).toBeUndefined();
		press("Enter");
		await act(async () => {});
		expect(mocks.navigate).not.toHaveBeenCalled();
	});

	it("says that nothing matches, and leaves Gemini to a deliberate choice", async () => {
		openPalette("zzzz");
		expect(await screen.findByText(/No trade in Main matches/)).toBeTruthy();
		expect(screen.getByText("Interpret with Gemini")).toBeTruthy();
		expect(chosenRow()).toBeUndefined();
		press("Enter");
		expect(mocks.extract).not.toHaveBeenCalled();
	});

	it("offers to try again when the search fails, and keeps the pages", async () => {
		mocks.find.mockRejectedValueOnce(new Error("offline"));
		openPalette("tr");
		await waitFor(() => expect(chosenRow()).toMatch(/could not be searched/));
		expect(screen.getByText("Go to Trades")).toBeTruthy();
		mocks.find.mockResolvedValue(GOLD);
		press("Enter");
		await waitFor(() => expect(chosenRow()).toMatch(/^Open/));
	});

	it("does not search without an account, or for a long text", async () => {
		mocks.account = undefined;
		openPalette("tr");
		expect(chosenRow()).toBe("Go to Trades");
		cleanup();
		mocks.account = { id: 7, name: "Main", currency: "USD" };
		openPalette("word ".repeat(30));
		await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
		expect(mocks.find).not.toHaveBeenCalled();
	});
});

describe("Enter: find or log", () => {
	it("opens the trade, not the form, for text that only names a side and a symbol", async () => {
		mocks.find.mockResolvedValue(GOLD);
		openPalette("short gold");
		press("Enter");
		await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(TRADE_9));
		expect(form()).toBeNull();
	});

	it("needs a second Enter for the form when no trade matches", async () => {
		openPalette("short gold");
		press("Enter");
		await screen.findByText(/No trade in Main matches/);
		expect(form()).toBeNull();
		expect(chosenRow()).toMatch(/^Log short XAUUSDM trade/);
		press("Enter");
		expect(form()).toBeTruthy();
	});

	it.each([
		"short gold 4550 0.01 lot",
		"log short gold",
		"deposit 1000",
		"log trade",
	])("opens the form at once for: %s", (text) => {
		mocks.find.mockResolvedValue(GOLD);
		openPalette(text);
		press("Enter");
		expect(form()).toBeTruthy();
		expect(mocks.navigate).not.toHaveBeenCalled();
	});

	it("starts at the first result again when the text changes and comes back", async () => {
		mocks.find.mockResolvedValue(GOLD);
		openPalette("short gold");
		await waitFor(() => expect(chosenRow()).toMatch(/^Open/));
		press("End");
		press("ArrowUp");
		expect(chosenRow()).toMatch(/^Log short XAUUSDM trade/);
		type("short goldx");
		type("short gold");
		press("Enter");
		await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith(TRADE_9));
		expect(form()).toBeNull();
	});

	it("chooses the first trade, not the form, after a click on Try again", async () => {
		mocks.find.mockRejectedValueOnce(new Error("offline"));
		openPalette("short gold");
		const retry = await screen.findByText(/could not be searched/);
		let answer: (found: FoundTrades) => void = () => {};
		mocks.find.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		);
		fireEvent.pointerMove(retry);
		fireEvent.click(retry);
		await waitFor(() => expect(chosenRow()).toBeUndefined());
		await act(async () => answer(GOLD));
		await waitFor(() => expect(chosenRow()).toMatch(/^Open/));
	});

	it("lets a click on Gemini replace an Enter that still waits, and Enter wait for Gemini", async () => {
		let answer: (found: FoundTrades) => void = () => {};
		mocks.find.mockImplementation(
			() =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		);
		mocks.extract.mockReturnValue(new Promise(() => {}));
		openPalette("something vague");
		press("Enter");
		fireEvent.click(screen.getByText("Interpret with Gemini"));
		press("Enter");
		await act(async () => answer(GOLD));
		expect(mocks.navigate).not.toHaveBeenCalled();
		expect(screen.getByText("Interpreting…")).toBeTruthy();
	});

	it("goes to a page at once for its exact name", () => {
		openPalette("calendar");
		press("Enter");
		expect(mocks.navigate).toHaveBeenCalledWith({ to: "/calendar" });
	});

	it("opens the first page after the search for a part of its name", async () => {
		openPalette("calen");
		press("Enter");
		await waitFor(() =>
			expect(mocks.navigate).toHaveBeenCalledWith({ to: "/calendar" }),
		);
	});

	it.each([
		["opens the first trade", { id: 7 }, TRADE_9],
		["does nothing without an account", undefined, undefined],
	])(
		"keeps an Enter from before the accounts are there: %s",
		async (_, account, page) => {
			mocks.find.mockResolvedValue(GOLD);
			mocks.account = undefined;
			mocks.isLoading = true;
			openPalette("xau 2");
			press("Enter");
			expect(mocks.find).not.toHaveBeenCalled();

			// The panel renders again after the pause for typing, now with the accounts.
			mocks.account = account;
			mocks.isLoading = false;
			await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
			expect(mocks.navigate.mock.calls).toEqual(page ? [[page]] : []);
		},
	);

	it("forgets Enter when the text changes before the answer", async () => {
		let answer: (found: FoundTrades) => void = () => {};
		mocks.find.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		);
		openPalette("xa");
		press("Enter");
		type("xau 2");
		await act(async () => answer(GOLD));
		expect(mocks.navigate).not.toHaveBeenCalled();
	});
});
