// @vitest-environment jsdom
import {
	QueryClient,
	QueryClientProvider,
	QueryObserver,
} from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TradeReviewAnnotation } from "@/components/journal/trade-review-annotation";
import { QueryKey, showSavedNote } from "@/lib/query-keys";
import {
	getTradeReviewAnnotation,
	saveTradeReviewAnnotation,
} from "@/server/tradeReviewActions";

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ activeAccount: { id: 7 } }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/server/tradeReviewActions", () => ({
	getTradeReviewAnnotation: vi.fn(),
	saveTradeReviewAnnotation: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({ useBlocker: vi.fn() }));

const OLD_LIST = {
	trades: [
		{ id: 1, notes: "Old", annotationRevision: 3 },
		{ id: 2, notes: "Other", annotationRevision: 9 },
	],
};
const LIST_KEY = [QueryKey.Trades, 7, { page: 1 }];
let client: QueryClient;
let stops: (() => void)[] = [];

/** A query that a page shows now. */
function show(queryKey: readonly unknown[], data: unknown = {}) {
	const read = vi.fn(async () => data);
	client.setQueryData(queryKey, data);
	const observer = new QueryObserver(client, { queryKey, queryFn: read });
	stops.push(observer.subscribe(() => {}));
	return read;
}
const noteOf = (id: number) =>
	client
		.getQueryData<typeof OLD_LIST>(LIST_KEY)
		?.trades.find((trade) => trade.id === id)?.notes;
const isStale = (queryKey: readonly unknown[]) =>
	client.getQueryState(queryKey)?.isInvalidated;

beforeEach(() => {
	client = new QueryClient({
		defaultOptions: { queries: { staleTime: 60_000, retry: false } },
	});
});
afterEach(() => {
	for (const stop of stops) stop();
	stops = [];
	cleanup();
	localStorage.clear();
	vi.clearAllMocks();
});

describe("a saved note in the cached reads", () => {
	const saved = { tradeId: 1, notes: "New", revision: 4 };

	it("shows in the list without a read of the list or of a total", () => {
		const reads = [
			show(LIST_KEY, OLD_LIST),
			show([QueryKey.DailyResults, 7]),
			show([QueryKey.TradeCounts, 7]),
			show([QueryKey.Accounts, "u1"]),
			show([QueryKey.ReviewQueue, "u1"]),
			show([QueryKey.Analytics, 7]),
		];
		showSavedNote(client, saved);
		expect(noteOf(1)).toBe("New");
		expect(noteOf(2)).toBe("Other");
		for (const read of reads) expect(read).not.toHaveBeenCalled();
	});

	it.each([
		QueryKey.Trade,
		QueryKey.PositionExecutions,
		QueryKey.PlaybookCheck,
		QueryKey.ReviewPeriod,
	])("reads %s again, for its note or its edit revision", (key) => {
		const read = show([key, 1]);
		showSavedNote(client, saved);
		expect(read).toHaveBeenCalledOnce();
	});

	it.each([
		QueryKey.Trades,
		QueryKey.Trade,
		QueryKey.Calendar,
		QueryKey.FindTrades,
		QueryKey.Analytics,
		QueryKey.PerformanceInsights,
		QueryKey.HomeTrades,
		QueryKey.ReviewPeriod,
		QueryKey.ReviewList,
		QueryKey.ImportUndo,
	])(
		"makes %s of another page old, so it is read when that page opens",
		(key) => {
			client.setQueryData([key, "other"], { trades: [] });
			showSavedNote(client, saved);
			expect(isStale([key, "other"])).toBe(true);
		},
	);

	it("keeps the newer note when the answer of an older save is late", () => {
		show(LIST_KEY, OLD_LIST);
		showSavedNote(client, { ...saved, notes: "Second", revision: 5 });
		showSavedNote(client, { ...saved, notes: "First", revision: 4 });
		expect(noteOf(1)).toBe("Second");
	});

	it("reads the list again when it loaded during the save", () => {
		const read = show(LIST_KEY, OLD_LIST);
		void client.invalidateQueries({ queryKey: LIST_KEY });
		expect(read).toHaveBeenCalledTimes(1);
		showSavedNote(client, saved);
		expect(read).toHaveBeenCalledTimes(2);
	});
});

describe("the note box", () => {
	const annotation = {
		revision: 3,
		fields: { notes: "Old" },
		reviewed: false,
		fingerprint: "f",
	};
	async function openNote() {
		vi.mocked(getTradeReviewAnnotation).mockResolvedValue(annotation as never);
		show(LIST_KEY, OLD_LIST);
		render(
			<QueryClientProvider client={client}>
				<TradeReviewAnnotation tradeId={1} />
			</QueryClientProvider>,
		);
		return screen.findByRole("textbox", { name: "Your note" });
	}
	const write = (box: HTMLElement, value: string) => {
		fireEvent.change(box, { target: { value } });
		fireEvent.blur(box);
	};

	it("says Saved while the trade still loads", async () => {
		vi.mocked(saveTradeReviewAnnotation).mockResolvedValue({
			revision: 4,
			fields: { notes: "New" },
		});
		const box = await openNote();
		const queryKey = [QueryKey.Trade, 7, 1];
		client.setQueryData(queryKey, {});
		const read = vi.fn(() => new Promise<never>(() => {}));
		stops.push(
			new QueryObserver(client, { queryKey, queryFn: read }).subscribe(
				() => {},
			),
		);
		write(box, "New");
		await waitFor(() => expect(noteOf(1)).toBe("New"));
		expect(await screen.findByText("Saved")).toBeTruthy();
		expect(read).toHaveBeenCalledOnce();
	});

	it.each([
		["a failed save", "Failed to fetch"],
		["a newer edit elsewhere", "This trade changed elsewhere."],
	])("keeps the old note in the list after %s", async (_name, message) => {
		vi.mocked(saveTradeReviewAnnotation).mockRejectedValue(new Error(message));
		const box = await openNote();
		write(box, "New");
		await waitFor(() => expect(saveTradeReviewAnnotation).toHaveBeenCalled());
		await waitFor(() => expect(screen.queryByText(/Saving/)).toBeNull());
		expect(noteOf(1)).toBe("Old");
		expect(isStale(LIST_KEY)).toBe(false);
		expect((box as HTMLTextAreaElement).value).toBe("New");
	});
});
