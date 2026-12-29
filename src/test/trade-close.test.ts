import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localDateTimeToIso } from "@/lib/date";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { newTradeSchema } from "@/lib/trade-capture";
import { CloseError } from "@/lib/trade-close";
import { calculateInitialRisk } from "@/lib/trade-risk";
import { createTrade, updateTrade } from "@/server/tradeActions";
import { correctTradeInitialRisk } from "@/server/tradeRiskActions";

const mocks = vi.hoisted(() => ({
	values: vi.fn(),
	where: vi.fn(),
	set: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => "user1" }));
vi.mock("@/db/risk-rule-context", () => ({
	loadRuleContext: async () => ({ version: null }),
}));
vi.mock("@/db", () => ({
	db: {
		select: () => ({ from: () => ({ where: mocks.where }) }),
		insert: () => ({
			values: (row: unknown) => {
				mocks.values(row);
				return {
					onConflictDoNothing: () => ({ returning: async () => [{ id: 1 }] }),
				};
			},
		}),
		update: () => ({
			set: (row: unknown) => {
				mocks.set(row);
				return { where: () => ({ returning: async () => [{ id: 2 }] }) };
			},
		}),
		execute: vi.fn(),
		batch: (statements: unknown[]) => Promise.all(statements),
	},
}));

const ENTRY = "2026-10-01T10:00:00.000Z";
const BEFORE = "2026-10-01T09:59:00.000Z";
const AFTER = "2026-10-01T12:00:00.000Z";
const capture = {
	symbol: "EURUSD",
	side: TradeSide.Long as TradeSide,
	entryPrice: "1.1",
	quantity: "0.2",
	portfolioId: 7,
	entryDate: ENTRY,
};
const saved = {
	...capture,
	id: 2,
	userId: "user1",
	entryDate: new Date(ENTRY),
	exitDate: null as Date | null,
	exitPrice: null as string | null,
	exitQuoteToAccountRate: null,
	fees: "0",
	netPnl: null,
	pnlCalculationSnapshot: null,
	initialRiskSnapshot: null,
	status: TradeStatus.Open as TradeStatus,
	importHash: null as string | null,
	brokerSource: null as string | null,
	executionCount: 0,
	groupedIntoId: null,
	editRevision: 4,
	annotationRevision: 0,
	setupId: null,
};
const closed = {
	...saved,
	status: TradeStatus.Closed,
	exitPrice: "1.11",
	exitDate: new Date(AFTER),
};
const closedWithoutTime = { ...closed, exitDate: null };

type Changes = Omit<
	Parameters<typeof updateTrade>[0]["data"],
	"id" | "expectedRevision"
>;
function edit(trade: typeof saved, changes: Changes) {
	mocks.where.mockResolvedValueOnce([trade]);
	return updateTrade({ data: { id: 2, expectedRevision: 4, ...changes } });
}
const written = () => mocks.set.mock.calls[0][0];

beforeEach(() => {
	vi.resetAllMocks();
	mocks.where.mockResolvedValue([{ currency: "USD", id: 7 }]);
});
afterEach(() => vi.unstubAllEnvs());

describe("a new trade", () => {
	it.each([
		["an exit before the entry", { exitPrice: "1.11", exitDate: BEFORE }],
		["an exit price with no time", { exitPrice: "1.11" }],
		["an exit price with a blank time", { exitPrice: "1.11", exitDate: "" }],
		["an exit time with no price", { exitDate: AFTER }],
		["Closed with no exit", { status: TradeStatus.Closed }],
	])("is refused with %s", async (_, exit) => {
		await expect(
			createTrade({ data: { ...capture, ...exit } }),
		).rejects.toThrow();
		expect(mocks.values).not.toHaveBeenCalled();
	});

	it("names the field of each problem", () => {
		const issues = (exit: object) =>
			newTradeSchema
				.safeParse({ ...capture, ...exit })
				.error?.issues.map(({ path, message }) => [path[0], message]);
		expect(issues({ exitPrice: "1.11" })).toEqual([
			["exitDate", CloseError.Time],
		]);
		expect(issues({ exitDate: AFTER })).toEqual([
			["exitPrice", CloseError.Price],
		]);
		expect(issues({ exitPrice: "1.11", exitDate: BEFORE })).toEqual([
			["exitDate", CloseError.ExitBeforeEntry],
		]);
	});

	it.each([
		[TradeSide.Long, ENTRY, "200.00"],
		[TradeSide.Long, AFTER, "200.00"],
		[TradeSide.Short, ENTRY, "-200.00"],
		[TradeSide.Short, AFTER, "-200.00"],
	])("saves a %s that closed at %s", async (side, exitDate, netPnl) => {
		await createTrade({
			data: { ...capture, side, exitPrice: "1.11", exitDate },
		});
		expect(mocks.values.mock.calls[0][0]).toMatchObject({
			status: TradeStatus.Closed,
			exitDate: new Date(exitDate),
			netPnl,
		});
	});

	it.each([
		// 01:30 on the clock of New York is 05:30Z, and 03:10 is 07:10Z: the hour from 02:00 does not exist.
		["America/New_York", "2026-03-08T01:30", "2026-03-08T03:10", 40],
		["Asia/Bangkok", "2026-03-08T23:50", "2026-03-09T00:10", 20],
	])("compares instants in %s", (zone, entry, exit, minutes) => {
		vi.stubEnv("TZ", zone);
		const exitPrice = "1.11";
		const isValid = (entryDate: string, exitDate: string) =>
			newTradeSchema.safeParse({ ...capture, exitPrice, entryDate, exitDate })
				.success;
		expect(isValid(entry, exit)).toBe(true);
		expect(isValid(exit, entry)).toBe(false);
		const [from, to] = [entry, exit].map(localDateTimeToIso);
		expect(isValid(from, to)).toBe(true);
		expect(isValid(to, from)).toBe(false);
		expect((Date.parse(to) - Date.parse(from)) / 60_000).toBe(minutes);
	});
});

describe("an edit of a saved trade", () => {
	it.each([
		["a changed exit time", closed, { exitDate: BEFORE }, "ExitBeforeEntry"],
		[
			"a changed entry time",
			closed,
			{ entryDate: "2026-10-01T12:01:00Z" },
			"EntryAfterExit",
		],
		[
			"a close before the entry",
			saved,
			{ exitPrice: "1.11", exitDate: BEFORE },
			"ExitBeforeEntry",
		],
		["a close with no time", saved, { exitPrice: "1.11" }, "Time"],
		[
			"a status of Closed with no price",
			saved,
			{ status: TradeStatus.Closed, exitDate: AFTER },
			"Price",
		],
		["an exit time alone", saved, { exitDate: AFTER }, "Price"],
		["a cleared exit time", closed, { exitDate: "" }, "TimeKept"],
	] as const)("refuses %s", async (_, trade, changes, error) => {
		await expect(edit(trade, changes)).rejects.toThrow(CloseError[error]);
		expect(mocks.set).not.toHaveBeenCalled();
	});

	it("closes at the time of the entry", async () => {
		await edit(saved, { exitPrice: "1.11", exitDate: ENTRY });
		expect(written()).toMatchObject({
			status: TradeStatus.Closed,
			exitDate: new Date(ENTRY),
		});
	});

	it("keeps a closed trade with no exit time editable", async () => {
		await edit(closedWithoutTime, {
			notes: "Late note",
			exitPrice: "1.12",
			exitDate: "",
			fees: "3",
		});
		expect(written()).toMatchObject({ notes: "Late note", netPnl: "397.00" });
		expect(written().exitDate).toBeUndefined();
	});

	it("adds the missing exit time to an old closed trade", async () => {
		await edit(closedWithoutTime, { exitDate: AFTER });
		expect(written().exitDate).toEqual(new Date(AFTER));
	});

	it("saves other facts of an old trade in the wrong order", async () => {
		await edit(
			{ ...closed, exitDate: new Date(BEFORE) },
			{ notes: "Checked", exitDate: BEFORE, fees: "1" },
		);
		expect(written()).toMatchObject({ notes: "Checked" });
	});

	it("can clear an old exit time on an open trade, which stays open", async () => {
		await edit({ ...saved, exitDate: new Date(AFTER) }, { exitDate: "" });
		expect(written()).toMatchObject({
			exitDate: null,
			status: TradeStatus.Open,
		});
	});

	it.each([
		["imported", { importHash: "hash" }],
		["broker", { brokerSource: "EXNESS" }],
	])("leaves an %s trade with its own rules", async (_, source) => {
		await edit({ ...closed, ...source }, { exitDate: BEFORE });
		expect(mocks.set).toHaveBeenCalledOnce();
	});
});

describe("a correction of the entry", () => {
	const correct = (entryDate: string, correctExecutionInputs = true) => {
		const plan = calculateInitialRisk({ ...capture, accountCurrency: "USD" });
		mocks.where.mockResolvedValueOnce([{ ...closed, ...plan }]);
		const { symbol, side, entryPrice, quantity } = capture;
		return correctTradeInitialRisk({
			data: {
				symbol,
				side,
				entryPrice,
				quantity,
				id: 2,
				expectedRevision: 4,
				reason: "Wrong time",
				entryDate,
				correctExecutionInputs,
			},
		});
	};

	it("cannot move the entry after the saved exit", async () => {
		await expect(correct("2026-10-01T12:01:00Z")).rejects.toThrow(
			CloseError.EntryAfterExit,
		);
		expect(mocks.set).not.toHaveBeenCalled();
	});
	it("can move the entry to the saved exit", async () => {
		await correct(AFTER);
		expect(written().entryDate).toEqual(new Date(AFTER));
	});
	it("does not check a correction of the plan alone", async () => {
		await correct("2026-10-01T12:01:00Z", false);
		expect(written()).not.toHaveProperty("entryDate");
	});
});
