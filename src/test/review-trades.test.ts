import { describe, expect, it, vi } from "vitest";
import { ExecutionKind } from "@/lib/position";
import type { ReviewTradeSnapshot } from "@/lib/review";
import { ReviewAutosave } from "@/lib/review-autosave";
import {
	changesSince,
	closedInReview,
	countInReview,
	resultInReview,
	reviewDays,
} from "@/lib/review-trades";
import { TradeStatus } from "@/lib/trade";

const trade = (patch: Partial<ReviewTradeSnapshot>) =>
	({
		id: 1,
		status: TradeStatus.Closed,
		entryDate: "2026-12-14T09:00:00Z",
		exitDate: "2026-12-15T01:00:00Z",
		netPnl: "50",
		notes: null,
		executionFingerprint: "a",
		...patch,
	}) as ReviewTradeSnapshot;
const exit = (
	executedAt: string,
	realizedPnl: string,
	closesPosition = false,
) => ({
	kind: ExecutionKind.Exit,
	executedAt,
	realizedPnl,
	closesPosition,
});
const money = (value: number) => `$${value}`;

describe("the trades of a review", () => {
	const partial = trade({
		id: 2,
		netPnl: "-10",
		fills: [
			exit("2026-12-14T10:00:00Z", "30"),
			exit("2026-12-16T10:00:00Z", "-5.5"),
		] as never,
	});

	it("counts only the exits inside the review of a position that is still open", () => {
		expect(resultInReview(partial)).toBe(24.5);
		expect(closedInReview(partial)).toBe(false);
		expect(countInReview([partial, trade({})])).toEqual({
			won: 1,
			lost: 0,
			breakeven: 0,
		});
		expect(resultInReview(trade({ status: TradeStatus.Open }))).toBeNull();
	});

	it("puts each result on its day in the review time zone", () => {
		expect(
			reviewDays([partial, trade({})], {
				timeZone: "America/New_York",
				dayEndsAt: 0,
			}),
		).toEqual([
			{ day: "2026-12-14", netPnl: 80, tradeCount: 2 },
			{ day: "2026-12-16", netPnl: -5.5, tradeCount: 1 },
		]);
	});

	it("says what changed after the review was finished", () => {
		const frozen = trade({ mistake: null });
		expect(changesSince(frozen, frozen, money)).toEqual([]);
		expect(changesSince(frozen, undefined, money)).toEqual([
			"This trade is no longer in these days.",
		]);
		expect(
			changesSince(
				frozen,
				trade({ netPnl: "40", notes: "Late.", mistake: "FOMO" }),
				money,
			),
		).toEqual(["Now $40.", "The note changed.", "The mistakes changed."]);
		expect(
			changesSince(frozen, trade({ executionFingerprint: "b" }), money),
		).toEqual(["Its prices or fills changed.", "The mistakes changed."]);
	});

	it("does not compare the mistake of a review that is older than that fact", () => {
		expect(changesSince(trade({}), trade({ mistake: "FOMO" }), money)).toEqual(
			[],
		);
	});
});

describe("the last save before a review is finished", () => {
	const store = () => {
		const values = new Map<string, string>();
		return {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => void values.set(key, value),
			removeItem: (key: string) => void values.delete(key),
		};
	};
	const server = { revision: 1, fields: { notes: "" } };

	it("waits for text that is on its way, and for text typed during that save", async () => {
		let revision = 1;
		const save = vi.fn(async (draft: { fields: { notes: string } }) => {
			await Promise.resolve();
			revision += 1;
			return { revision, fields: draft.fields };
		});
		const editor = new ReviewAutosave("key", server, store(), save);
		editor.edit({ notes: "first" });
		const settled = editor.settle();
		editor.edit({ notes: "first and second" });
		expect(await settled).toMatchObject({
			status: "saved",
			revision: 3,
			fields: { notes: "first and second" },
		});
		expect(save).toHaveBeenCalledTimes(2);
	});

	it("gives the failed state back, so the review is not finished without the text", async () => {
		const save = vi.fn().mockRejectedValue(new Error("network"));
		const editor = new ReviewAutosave("key", server, store(), save);
		editor.edit({ notes: "keep me" });
		expect(await editor.settle()).toMatchObject({
			status: "error",
			fields: { notes: "keep me" },
		});
	});
});
