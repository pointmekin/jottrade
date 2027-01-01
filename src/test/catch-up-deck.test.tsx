// @vitest-environment jsdom
import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CatchUpPage } from "@/components/catch-up/catch-up-page";
import { useCatchUpDevice, useCatchUpStore } from "@/lib/catch-up-store";
import { TradeSide, TradeStatus } from "@/lib/trade";
import {
	type CatchUpTrade,
	getCatchUpCard,
	getCatchUpEnd,
	getCatchUpRound,
} from "@/server/catchUpActions";
import {
	getTradeReviewAnnotation,
	saveTradeMistake,
	saveTradeReviewAnnotation,
} from "@/server/tradeReviewActions";
import { withUse } from "./accounts-mock";

const account = { id: 7, name: "Main", currency: "USD" };
vi.mock("@/server/accountArchiveActions", () => ({}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => withUse({ accounts: [account], activeAccount: account }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "user-1" } } }) },
}));
vi.mock("@/server/catchUpActions", () => ({
	getCatchUpRound: vi.fn(),
	getCatchUpCard: vi.fn(),
	getCatchUpEnd: vi.fn(),
}));
vi.mock("@/server/tradeReviewActions", () => ({
	getTradeReviewAnnotation: vi.fn(),
	saveTradeMistake: vi.fn(),
	saveTradeReviewAnnotation: vi.fn(),
}));
vi.mock("@/server/sampleAccountActions", () => ({
	openSampleAccount: vi.fn(),
	removeSampleAccount: vi.fn(),
}));
vi.mock("@/server/candleActions", () => ({ getTradeCandles: vi.fn() }));
vi.mock("@/components/journal/trade-chart", () => ({ TradeChart: () => null }));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

const trade = (id: number, symbol: string): CatchUpTrade => ({
	id,
	portfolioId: 7,
	symbol,
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date("2026-12-22T14:10:00Z"),
	exitDate: new Date("2026-12-22T15:01:00Z"),
	entryPrice: "100",
	exitPrice: "110",
	targetPrice: null,
	initialTargetPrice: null,
	initialStopPrice: null,
	managementStopPrice: null,
	initialRiskAmount: null,
	initialRiskSnapshot: null,
	executionCount: 0,
	quantity: "1",
	netPnl: "10",
	returnPercent: null,
	brokerSource: null,
	mistake: null,
	notes: null,
	annotationRevision: 0,
	fingerprint: `print-${id}`,
	day: "2026-12-22",
	isChanged: false,
	brokenRules: [],
});
const CARDS = [trade(1, "FIRST"), trade(2, "SECOND"), trade(3, "THIRD")];
const saved = (revision: number, notes = "") =>
	({ revision, fields: { notes }, reviewed: true }) as never;

const isFront = async (symbol: string) =>
	waitFor(() =>
		expect(
			screen
				.getByRole("article", { name: `${symbol} Long` })
				.hasAttribute("inert"),
		).toBe(false),
	);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const reviews = () =>
	vi
		.mocked(saveTradeReviewAnnotation)
		.mock.calls.map(([call]) => (call as { data: { review: string } }).data);

async function setup() {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<QueryClientProvider client={client}>
			<CatchUpPage />
		</QueryClientProvider>,
	);
	await isFront("FIRST");
}

beforeEach(() => {
	globalThis.ResizeObserver ??= class {
		observe() {}
		unobserve() {}
		disconnect() {}
	};
	// Reduced motion, so a card leaves at once.
	window.matchMedia = vi.fn(() => ({ matches: true })) as never;
	vi.mocked(getCatchUpRound).mockResolvedValue({
		cards: CARDS,
		mistakes: ["Moved Stop", "FOMO"],
		moreCount: 0,
		lastId: 3,
	});
	vi.mocked(getCatchUpCard).mockImplementation((async ({
		data,
	}: {
		data: { id: number };
	}) => CARDS.find(({ id }) => id === data.id)) as never);
	vi.mocked(getCatchUpEnd).mockResolvedValue({
		waiting: 0,
		arrived: 0,
		readyDay: null,
	});
	vi.mocked(saveTradeReviewAnnotation).mockImplementation((async ({
		data,
	}: {
		data: { expectedRevision: number; notes: string };
	}) => saved(data.expectedRevision + 1, data.notes)) as never);
	vi.mocked(getTradeReviewAnnotation).mockResolvedValue(saved(4, "Kept"));
	useCatchUpStore.setState({ rounds: {} });
	useCatchUpDevice.setState({ later: {}, knowsSwipe: false });
});

afterEach(() => {
	act(() => onlineManager.setOnline(true));
	cleanup();
	localStorage.clear();
	vi.resetAllMocks();
});

describe("Catch up", () => {
	it("marks a trade as reviewed, and hides the hint for good", async () => {
		await setup();
		expect(screen.getByText(/^Swipe right/)).toBeTruthy();
		fireEvent.click(button(/^Reviewed/));
		await isFront("SECOND");
		expect(screen.getByText("2 left")).toBeTruthy();
		expect(screen.queryByText(/^Swipe right/)).toBeNull();
		await waitFor(() =>
			expect(reviews()).toEqual([
				expect.objectContaining({
					id: 1,
					review: "COMPLETE",
					expectedFingerprint: "print-1",
				}),
			]),
		);
	});

	it("saves the note before the review, with the revision of that save", async () => {
		await setup();
		fireEvent.keyDown(window, { key: "c" });
		const field = screen.getByLabelText("Your note on FIRST");
		fireEvent.change(field, { target: { value: "Waited" } });
		// The keys of the deck are letters of the note now.
		fireEvent.keyDown(field, { key: "u" });
		fireEvent.keyDown(field, { key: "Escape" });
		expect(screen.queryByLabelText("Your note on FIRST")).toBeNull();
		fireEvent.keyDown(window, { key: "ArrowRight" });
		await waitFor(() =>
			expect(
				reviews().map((data) => ({ ...data, expectedFingerprint: undefined })),
			).toMatchObject([
				{ review: "KEEP", notes: "Waited", expectedRevision: 0 },
				{ review: "COMPLETE", notes: "Waited", expectedRevision: 1 },
			]),
		);
	});

	it("keeps a trade for later on this device, and Undo brings it back", async () => {
		await setup();
		fireEvent.keyDown(window, { key: "ArrowLeft" });
		await isFront("SECOND");
		expect(useCatchUpDevice.getState().later["user-1:7"]).toEqual([1]);
		expect(reviews()).toEqual([]);
		fireEvent.click(button("Undo"));
		await isFront("FIRST");
		expect(useCatchUpDevice.getState().later["user-1:7"]).toEqual([]);
		expect(button("Undo").hasAttribute("disabled")).toBe(true);
	});

	it("opens a review again on Undo, and keeps the note", async () => {
		await setup();
		fireEvent.click(button(/^Reviewed/));
		await waitFor(() => expect(reviews()).toHaveLength(1));
		fireEvent.keyDown(window, { key: "u" });
		await isFront("FIRST");
		await waitFor(() =>
			expect(reviews()[1]).toMatchObject({
				id: 1,
				review: "REOPEN",
				expectedRevision: 4,
				notes: "Kept",
			}),
		);
	});

	it("marks a trade as reviewed again while its Undo is still on its way", async () => {
		await setup();
		fireEvent.click(button(/^Reviewed/));
		await waitFor(() => expect(reviews()).toHaveLength(1));
		await isFront("SECOND");
		let sendStored = () => {};
		vi.mocked(getTradeReviewAnnotation).mockReturnValueOnce(
			new Promise((resolve) => {
				sendStored = () => resolve(saved(1));
			}) as never,
		);
		fireEvent.click(button("Undo"));
		await isFront("FIRST");
		fireEvent.click(button(/^Reviewed/));
		await isFront("SECOND");
		expect(reviews()).toHaveLength(1);
		sendStored();
		await waitFor(() =>
			expect(reviews()).toMatchObject([
				{ id: 1, review: "COMPLETE", expectedRevision: 0 },
				{ id: 1, review: "REOPEN", expectedRevision: 1 },
				{ id: 1, review: "COMPLETE", expectedRevision: 2 },
			]),
		);
	});

	it("brings the card back with the reason when the save fails", async () => {
		vi.mocked(saveTradeReviewAnnotation).mockRejectedValueOnce(
			new Error("The trade changed."),
		);
		await setup();
		fireEvent.click(button(/^Reviewed/));
		await isFront("FIRST");
		const card = screen.getByRole("article", { name: "FIRST Long" });
		expect((await within(card).findByRole("alert")).textContent).toMatch(
			/^This trade changed since you opened it/,
		);
		expect(screen.getByText("3 left")).toBeTruthy();
	});

	it("waits while the device is offline, and Undo sends nothing", async () => {
		await setup();
		act(() => onlineManager.setOnline(false));
		expect(screen.getByText(/^Offline\./)).toBeTruthy();
		fireEvent.click(button(/^Reviewed/));
		await isFront("SECOND");
		fireEvent.click(button(/^Reviewed/));
		await isFront("THIRD");
		fireEvent.click(button("Undo"));
		await isFront("SECOND");
		expect(reviews()).toEqual([]);
		act(() => onlineManager.setOnline(true));
		await waitFor(() => expect(reviews()).toHaveLength(1));
		expect(reviews()[0]).toMatchObject({ id: 1, review: "COMPLETE" });
	});

	it("chooses a mistake with its number, and shows it at the end", async () => {
		// The next read of the card has the mistake too.
		vi.mocked(saveTradeMistake).mockImplementation((async () => {
			vi.mocked(getCatchUpCard).mockImplementation((async ({
				data,
			}: {
				data: { id: number };
			}) => ({
				...CARDS[data.id - 1],
				mistake: data.id === 1 ? "Moved Stop" : null,
			})) as never);
		}) as never);
		vi.mocked(getCatchUpEnd).mockResolvedValue({
			waiting: 12,
			arrived: 0,
			readyDay: null,
		});
		await setup();
		fireEvent.keyDown(window, { key: "1" });
		await waitFor(() =>
			expect(vi.mocked(saveTradeMistake)).toHaveBeenCalledWith({
				data: expect.objectContaining({ id: 1, mistake: "Moved Stop" }),
			}),
		);
		for (const next of ["SECOND", "THIRD"]) {
			fireEvent.keyDown(window, { key: "ArrowRight" });
			await isFront(next);
		}
		fireEvent.keyDown(window, { key: "ArrowLeft" });
		expect(await screen.findByText("Done for now")).toBeTruthy();
		expect(
			screen.getByText("2 trades reviewed, 1 kept for later."),
		).toBeTruthy();
		const words = screen.getByRole("list", { name: "What you said" });
		expect(within(words).getAllByRole("listitem")).toHaveLength(1);
		expect(words.textContent).toContain("Long, moved stop");
		fireEvent.click(
			await screen.findByRole("button", { name: "Show 10 more" }),
		);
		await waitFor(() => expect(getCatchUpRound).toHaveBeenCalledTimes(2));
		expect(vi.mocked(getCatchUpRound).mock.calls[1][0]).toMatchObject({
			data: { later: [3] },
		});
	});

	describe("with motion", () => {
		const card = (symbol: string) =>
			screen.getByRole("article", { name: `${symbol} Long`, hidden: true });
		const move = (points: [number, number][]) => {
			const [[x, y], ...rest] = points;
			const at = (clientX: number, clientY: number) => ({
				pointerId: 1,
				clientX,
				clientY,
			});
			fireEvent.pointerDown(card("FIRST"), at(x, y));
			for (const [nextX, nextY] of rest)
				fireEvent.pointerMove(card("FIRST"), at(nextX, nextY));
			const last = rest[rest.length - 1];
			fireEvent.pointerUp(card("FIRST"), at(...last));
		};
		beforeEach(() => {
			window.matchMedia = vi.fn(() => ({ matches: false })) as never;
			Element.prototype.setPointerCapture = vi.fn();
		});

		it("moves only the card that leaves, so the next one is in place at once", async () => {
			await setup();
			const next = card("SECOND");
			fireEvent.click(button(/^Reviewed/));
			expect(card("FIRST").style.opacity).toBe("0");
			expect(card("FIRST").style.transform).not.toContain("translateX(0px)");
			expect(next.style.transform).toBe("translateY(0px) scale(1)");
			await isFront("SECOND");
			expect(card("SECOND")).toBe(next);
			expect(next.style.transform).toBe("translateX(0px) rotate(0deg)");
			expect(next.style.opacity).not.toBe("0");
			expect(card("THIRD").style.transform).toBe(
				"translateY(10px) scale(0.96)",
			);
		});

		it("takes a swipe that starts down, as a thumb makes it", async () => {
			await setup();
			move([
				[100, 300],
				[102, 330],
				[160, 345],
				[600, 350],
			]);
			await isFront("SECOND");
			expect(screen.getByText("2 left")).toBeTruthy();
		});

		it("forgets a mouse that let go outside the card", async () => {
			await setup();
			const mouse = { pointerId: 1, pointerType: "mouse", clientY: 300 };
			fireEvent.pointerDown(card("FIRST"), { ...mouse, clientX: 100 });
			fireEvent.pointerMove(card("FIRST"), { ...mouse, clientX: 600 });
			expect(card("FIRST").style.transform).toBe(
				"translateX(0px) rotate(0deg)",
			);
		});

		it("does not answer when the finger only goes up", async () => {
			await setup();
			move([
				[100, 500],
				[110, 300],
				[130, 100],
			]);
			expect(card("FIRST").style.transform).toBe(
				"translateX(0px) rotate(0deg)",
			);
			expect(screen.getByText("3 left")).toBeTruthy();
		});
	});

	it("offers the review of a day that is ready first", async () => {
		vi.mocked(getCatchUpEnd).mockResolvedValue({
			waiting: 4,
			arrived: 0,
			readyDay: "2026-12-22",
		});
		await setup();
		for (const next of ["SECOND", "THIRD"]) {
			fireEvent.click(button(/^Reviewed/));
			await isFront(next);
		}
		fireEvent.click(button(/^Reviewed/));
		const finish = await screen.findByRole("link", {
			name: "Finish Tue Dec 22",
		});
		expect(finish.getAttribute("href")).toContain("day=2026-12-22");
		expect(screen.getByRole("link", { name: "Close" })).toBeTruthy();
	});
});
