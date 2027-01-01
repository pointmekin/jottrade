import { describe, expect, it } from "vitest";
import {
	type AddFill,
	AddGap,
	AddOutcome,
	type AddTrade,
	losingAdds,
	savedFills,
} from "@/lib/losing-add";
import { ExecutionKind } from "@/lib/position";
import { TradeSide, TradeStatus } from "@/lib/trade";

const at = (hour: number) => new Date(Date.UTC(2026, 8, 1, hour));

type Values = Partial<Omit<AddTrade, "fills">> & {
	price?: string | null;
	quantity?: string | null;
	closed?: number | null;
};

/** One entry, and one exit with `closed`. A null `closed` is a close without a time. */
function trade(id: number, hour: number, values: Values = {}): AddTrade {
	const { price = "100", quantity = "1", closed, ...rest } = values;
	const status = closed === undefined ? TradeStatus.Open : TradeStatus.Closed;
	const facts = {
		status,
		entryDate: at(hour),
		exitDate: closed === undefined || closed === null ? null : at(closed),
		entryPrice: price,
		quantity,
	};
	return {
		id,
		portfolioId: 1,
		symbol: "BTCUSDT",
		side: TradeSide.Long,
		status,
		fills: savedFills(facts),
		...rest,
	};
}

const entry = (
	hour: number,
	price: number | null,
	quantity: number | null = 1,
): AddFill => ({ kind: ExecutionKind.Entry, at: at(hour), price, quantity });
const exit = (hour: number, quantity: number): AddFill => ({
	kind: ExecutionKind.Exit,
	at: at(hour),
	price: 100,
	quantity,
});
const position = (fills: AddFill[], values: Partial<AddTrade> = {}) => ({
	...trade(1, 0),
	fills,
	...values,
});

const outcomes = (...trades: AddTrade[]) =>
	Object.fromEntries(
		Array.from(losingAdds(trades), ([id, { outcome }]) => [id, outcome]),
	);
const { Added, NotAdded, Unknown } = AddOutcome;
const Short = { side: TradeSide.Short };

describe("an entry while an earlier trade is open", () => {
	it("finds a long below the average, and a short above it", () => {
		expect(outcomes(trade(1, 1), trade(2, 2, { price: "95" }))).toEqual({
			1: NotAdded,
			2: Added,
		});
		expect(
			outcomes(trade(1, 1, Short), trade(2, 2, { ...Short, price: "105" })),
		).toEqual({ 1: NotAdded, 2: Added });
	});

	it("does not find the same or a better price", () => {
		for (const price of ["100", "105"])
			expect(outcomes(trade(1, 1), trade(2, 2, { price }))[2]).toBe(NotAdded);
		for (const price of ["100", "95"])
			expect(
				outcomes(trade(1, 1, Short), trade(2, 2, { ...Short, price }))[2],
			).toBe(NotAdded);
	});

	it("reads an equal price as equal after the average of different sizes", () => {
		const open = ["0.1", "0.2", "0.7"].map((quantity, index) =>
			trade(index + 1, index, { price: "1.1", quantity }),
		);
		expect(outcomes(...open, trade(4, 5, { price: "1.1" }))[4]).toBe(NotAdded);
		const fills = [entry(1, 1.1, 0.1), entry(2, 1.3, 0.2), entry(3, 1.1, 0.7)];
		const average = (1.1 * 0.1 + 1.3 * 0.2 + 1.1 * 0.7) / 1;
		expect(
			outcomes(position(fills), trade(4, 5, { price: String(average) }))[4],
		).toBe(NotAdded);
	});

	it("does not find an entry after the earlier trade closed, also at that moment", () => {
		for (const closed of [2, 3])
			expect(
				outcomes(trade(1, 1, { closed }), trade(2, 3, { price: "95" }))[2],
			).toBe(NotAdded);
		expect(
			outcomes(trade(1, 1, { closed: 4 }), trade(2, 3, { price: "95" }))[2],
		).toBe(Added);
	});

	it("does not count another side, symbol or account, or a pending order", () => {
		const others: Partial<AddTrade>[] = [
			Short,
			{ symbol: "ETHUSDT" },
			{ portfolioId: 2 },
			{ status: TradeStatus.Pending },
		];
		for (const other of others)
			expect(
				outcomes(trade(1, 1, other), trade(2, 2, { price: "95" }))[2],
			).toBe(NotAdded);
	});

	it("does not read two rows of one entry as an add", () => {
		expect(
			outcomes(
				trade(1, 1, { closed: 2, quantity: "0.4" }),
				trade(2, 1, { closed: 5, quantity: "0.6" }),
			),
		).toEqual({ 1: NotAdded, 2: NotAdded });
		// Both rows are the same add to the trade before them.
		expect(
			outcomes(
				trade(1, 1),
				trade(2, 2, { price: "95", closed: 3 }),
				trade(3, 2, { price: "95", closed: 5 }),
			),
		).toEqual({ 1: NotAdded, 2: Added, 3: Added });
	});

	it("weighs the average by the open size", () => {
		const open = [
			trade(1, 1, { quantity: "3" }),
			trade(2, 2, { price: "110", quantity: "1" }),
		];
		expect(outcomes(...open, trade(3, 3, { price: "102" }))[3]).toBe(Added);
		expect(outcomes(...open, trade(3, 3, { price: "103" }))[3]).toBe(NotAdded);
	});

	it("gives the first open entry, the new one and the average", () => {
		const checks = losingAdds([
			trade(1, 1),
			trade(2, 2, { price: "110" }),
			trade(3, 3, { price: "102" }),
		]);
		expect(checks.get(3)).toEqual({
			outcome: Added,
			entry: { tradeId: 3, at: at(3), price: 102 },
			earlier: { tradeId: 1, at: at(1), price: 100 },
			average: 105,
		});
	});
});

describe("trades that the trader typed in one minute", () => {
	const typed = { isTyped: true };

	it("finds the add in the saved order, also when the ids are not sorted", () => {
		const first = trade(1, 1, typed);
		const second = trade(2, 1, { ...typed, price: "95" });
		for (const order of [
			[first, second],
			[second, first],
		])
			expect(outcomes(...order)).toEqual({ 1: NotAdded, 2: Added });
		expect(
			outcomes(trade(1, 1, { ...typed, price: "95" }), trade(2, 1, typed)),
		).toEqual({ 1: NotAdded, 2: NotAdded });
	});

	it("does not count a trade that also closed in that minute", () => {
		expect(
			outcomes(
				trade(1, 1, { ...typed, closed: 1 }),
				trade(2, 1, { ...typed, price: "95" }),
			)[2],
		).toBe(NotAdded);
	});

	it("keeps the order of the fills of one position", () => {
		expect(outcomes(position([entry(1, 100), entry(1, 95)], typed))[1]).toBe(
			Added,
		);
	});

	it("keeps a partial exit between two entries of one position", () => {
		const added = [
			entry(1, 100, 3),
			exit(1, 2),
			entry(1, 104),
			entry(1, 101.5),
		];
		expect(outcomes(position(added, typed))[1]).toBe(Added);
		const kept = position([entry(2, 100, 10), exit(2, 9), entry(2, 96)], {
			...typed,
			id: 2,
		});
		const first = trade(1, 1, { ...typed, price: "90" });
		expect(outcomes(first, kept)[2]).toBe(NotAdded);
	});

	it("does not change the rows of a file", () => {
		expect(outcomes(trade(1, 1), trade(2, 1, { price: "95" }))).toEqual({
			1: NotAdded,
			2: NotAdded,
		});
	});
});

describe("a later entry in one position", () => {
	it("finds the add and counts the position once", () => {
		const checks = losingAdds([
			position([entry(1, 100), entry(2, 95), entry(3, 90), exit(4, 3)]),
		]);
		expect([...checks]).toHaveLength(1);
		expect(checks.get(1)).toMatchObject({
			outcome: Added,
			entry: { price: 95 },
		});
		expect(outcomes(position([entry(1, 100), entry(2, 105)]))[1]).toBe(
			NotAdded,
		);
		expect(outcomes(position([entry(1, 100), entry(2, 105)], Short))[1]).toBe(
			Added,
		);
	});

	it("uses only the part that is still open after an exit", () => {
		// With the trade that closed, the average is 110 and 105 is below it.
		const closing = (quantity: number) =>
			position([entry(1, 120), exit(3, quantity)]);
		const other = trade(2, 2, { price: "100" });
		const next = trade(3, 4, { price: "105" });
		expect(outcomes(closing(1), other, next)[3]).toBe(NotAdded);
		expect(outcomes(closing(0.9), other, next)[3]).toBe(NotAdded);
		expect(outcomes(closing(0.1), other, next)[3]).toBe(Added);
	});

	it("keeps the saved order of an entry and an exit at one moment", () => {
		expect(
			outcomes(position([entry(1, 100), entry(2, 95), exit(2, 2)]))[1],
		).toBe(Added);
	});

	it("does not read the entries of one moment as adds to each other", () => {
		expect(
			outcomes(position([entry(1, 100), entry(1, 95), exit(4, 2)]))[1],
		).toBe(NotAdded);
	});
});

describe("a missing fact", () => {
	const gapOf = (id: number, ...trades: AddTrade[]) =>
		losingAdds(trades).get(id);

	it("is not known without the price of the new or the earlier entry", () => {
		expect(gapOf(2, trade(1, 1), trade(2, 2, { price: null }))).toEqual({
			outcome: Unknown,
			gap: AddGap.OwnPrice,
		});
		expect(
			gapOf(2, trade(1, 1, { price: null }), trade(2, 2, { price: "95" })),
		).toEqual({ outcome: Unknown, gap: AddGap.EarlierFact });
	});

	it("is not known without the close time of an earlier trade", () => {
		const next = trade(2, 9, { price: "95" });
		const gap = { outcome: Unknown, gap: AddGap.EarlierExitTime };
		expect(gapOf(2, trade(1, 1, { closed: null }), next)).toEqual(gap);
		// A close before the entry is a wrong time.
		expect(gapOf(2, trade(1, 3, { closed: 1 }), next)).toEqual(gap);
	});

	it("needs a size only for the average of two prices", () => {
		const first = trade(1, 1, { quantity: null });
		const last = trade(3, 3, { price: "90" });
		expect(gapOf(3, first, last)?.outcome).toBe(Added);
		expect(gapOf(3, first, trade(2, 2, { price: "105" }), last)).toEqual({
			outcome: Unknown,
			gap: AddGap.EarlierFact,
		});
	});

	it("is not known for a position with only an average price, or after one", () => {
		const average = trade(1, 1, { isAverage: true });
		expect(gapOf(1, average)).toEqual({
			outcome: Unknown,
			gap: AddGap.OwnEntries,
		});
		expect(
			gapOf(2, trade(1, 1), trade(2, 2, { price: "95", isAverage: true })),
		).toEqual({ outcome: Unknown, gap: AddGap.OwnEntries });
		expect(gapOf(2, average, trade(2, 2, { price: "95" }))).toEqual({
			outcome: Unknown,
			gap: AddGap.EarlierFact,
		});
	});

	it("does not matter for the first entry, because nothing was open", () => {
		expect(outcomes(trade(1, 1, { price: null }))[1]).toBe(NotAdded);
	});

	it("does not hide an add that is known", () => {
		expect(
			outcomes(position([entry(1, 100), entry(2, 95), entry(3, null)]))[1],
		).toBe(Added);
		expect(
			outcomes(position([entry(1, 100), entry(2, 110), entry(3, null)]))[1],
		).toBe(Unknown);
	});
});
