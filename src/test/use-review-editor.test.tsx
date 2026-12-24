// @vitest-environment jsdom
import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, it, vi } from "vitest";
import {
	type Review,
	reviewPeriodKey,
	useReviewEditor,
} from "@/hooks/use-review-editor";
import { QueryKey } from "@/lib/query-keys";
import { EMPTY_REVIEW_FIELDS, ReviewKind } from "@/lib/review";
import { getReviewPeriod, saveReviewPeriod } from "@/server/reviewActions";

vi.mock("@tanstack/react-router", () => ({ useBlocker: () => {} }));
vi.mock("@/server/reviewActions", () => ({
	getReviewPeriod: vi.fn(),
	saveReviewPeriod: vi.fn(),
	reopenReviewPeriod: vi.fn(),
	answerReviewPromise: vi.fn(),
}));

const START = "2026-12-23";
const SCOPE = { userId: "u1", portfolioId: 1, kind: ReviewKind.Daily };
const KEY = reviewPeriodKey(SCOPE, START);
const reviewAt = (revision: number, intent: string) =>
	({
		revision,
		fields: { ...EMPTY_REVIEW_FIELDS, intent },
		window: { periodStart: START },
		sources: { trades: [] },
	}) as unknown as Review;

it("keeps the saved text in the cache when an older read arrives after the save", async () => {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
	});
	client.setQueryData(KEY, reviewAt(1, "old"));
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	let answerOldRead = (_: Review) => {};
	vi.mocked(getReviewPeriod)
		.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					answerOldRead = resolve;
				}),
		)
		.mockResolvedValue(reviewAt(2, "new"));
	vi.mocked(saveReviewPeriod).mockResolvedValue({
		revision: 2,
		fields: { ...EMPTY_REVIEW_FIELDS, intent: "new" },
	} as never);
	const { result } = renderHook(
		() => {
			const query = useQuery({
				queryKey: KEY,
				queryFn: () => getReviewPeriod({} as never),
			});
			return useReviewEditor(query.data as Review, SCOPE);
		},
		{ wrapper },
	);

	// A saved trade note refreshes the review, and that read is slow.
	void client.invalidateQueries({ queryKey: KEY });
	await waitFor(() => expect(getReviewPeriod).toHaveBeenCalledTimes(1));
	await act(async () => {
		result.current.autosave.edit({ ...EMPTY_REVIEW_FIELDS, intent: "new" });
		await result.current.autosave.flush();
	});
	await act(async () => answerOldRead(reviewAt(1, "old")));

	expect(client.getQueryData<Review>(KEY)).toMatchObject({
		revision: 2,
		fields: { intent: "new" },
	});
	// The stopped read runs again, so its news is not lost.
	expect(getReviewPeriod).toHaveBeenCalledTimes(2);
});

it("refreshes the list of days when the first save creates the draft", async () => {
	const client = new QueryClient();
	const invalidate = vi.spyOn(client, "invalidateQueries");
	const listRefreshes = () =>
		invalidate.mock.calls.filter(
			([filters]) => filters?.queryKey?.[0] === QueryKey.ReviewList,
		).length;
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	const saved = (revision: number, intent: string) =>
		vi.mocked(saveReviewPeriod).mockResolvedValueOnce({
			revision,
			fields: { ...EMPTY_REVIEW_FIELDS, intent },
		} as never);
	const review = reviewAt(0, "");
	const { result } = renderHook(() => useReviewEditor(review, SCOPE), {
		wrapper,
	});
	const write = (intent: string) =>
		act(async () => {
			result.current.autosave.edit({ ...EMPTY_REVIEW_FIELDS, intent });
			await result.current.autosave.flush();
		});

	saved(1, "Rest.");
	await write("Rest.");
	expect(listRefreshes()).toBe(1);
	saved(2, "Rest. Read.");
	await write("Rest. Read.");
	expect(listRefreshes()).toBe(1);
});
