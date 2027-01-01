import { describe, expect, it, vi } from "vitest";
import { buildSampleJournal } from "@/db/sample-journal";
import { evaluateCompliance } from "@/lib/risk-rule-compliance";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { SAMPLE_TRADES, SampleSetup } from "@/lib/sample-trades";
import { TradeStatus } from "@/lib/trade";

vi.mock("@/db", () => ({ db: {} }));

const ZONES = [
	"UTC",
	"Asia/Bangkok",
	"America/Los_Angeles",
	"Pacific/Kiritimati",
];
const DAY_MS = 86_400_000;

const build = (now: Date, timeZone: string) =>
	buildSampleJournal({
		userId: "invented",
		timeZone,
		now,
		ids: {
			account: 1,
			review: 1,
			strategies: { [SampleSetup.Breakout]: 1, [SampleSetup.Pullback]: 2 },
			trades: SAMPLE_TRADES.map((_, index) => index + 1),
		},
	});

describe("the journal of the sample account", () => {
	// A Monday just after midnight UTC, a Sunday, and the days of a clock change.
	it.each([
		"2026-12-28T00:05:00Z",
		"2026-12-27T12:00:00Z",
		"2026-11-01T09:30:00Z",
		"2027-03-14T10:00:00Z",
	])("has only past trades of the last two months at %s", async (text) => {
		const now = new Date(text);
		for (const timeZone of ZONES) {
			const { trades } = await build(now, timeZone);
			for (const { entryDate, exitDate } of trades) {
				expect(entryDate.getTime()).toBeLessThan(now.getTime());
				expect((exitDate ?? entryDate).getTime()).toBeLessThan(now.getTime());
				expect(now.getTime() - entryDate.getTime()).toBeLessThan(65 * DAY_MS);
			}
		}
	});

	it("has what each page needs", async () => {
		const { trades, review } = await build(
			new Date("2026-12-28T08:00:00Z"),
			"UTC",
		);
		const closed = trades.filter(({ status }) => status === TradeStatus.Closed);
		expect(closed.length).toBeGreaterThanOrEqual(38);
		expect(trades.length - closed.length).toBe(1);
		expect(closed.every(({ netPnl }) => Number(netPnl) !== 0)).toBe(true);
		expect(closed.some(({ mistake }) => mistake)).toBe(true);
		const waiting = closed.filter((trade) => !("reviewedAt" in trade));
		expect(waiting.length).toBeGreaterThanOrEqual(2);
		expect(waiting.length).toBeLessThan(10);
		expect(trades.every((trade) => trade.initialRiskAmount)).toBe(true);
		expect(review.completedAt).toBeInstanceOf(Date);
	});

	it("keeps the rule for a stop on each trade, when the trader turns it on", async () => {
		const { trades, rules } = await build(
			new Date("2026-12-28T08:00:00Z"),
			"UTC",
		);
		const { tallies } = evaluateCompliance(
			{
				currency: "USD",
				versions: [
					{
						...rules,
						dayEndsAt: 0,
						effectiveFrom: new Date(0),
						rules: { ...rules.rules, requireStop: true },
					},
				],
				cashFlows: [],
				trades: trades.map((trade) => ({
					...trade,
					netPnl: trade.netPnl === null ? null : Number(trade.netPnl),
					imported: false,
					plan: trade,
				})),
			},
			{ from: null, to: null },
		);
		expect(
			tallies.find(({ kind }) => kind === RiskRuleKind.RequiredStop),
		).toMatchObject({ pass: trades.length, violated: 0, unknown: 0 });
	});
});
