import { describe, expect, it } from "vitest";
import { progressOf, ScrollPart } from "@/hooks/use-scroll-progress";
import { checkPlan, PLAN } from "@/lib/landing-rules";
import {
	SAMPLE_DAYS,
	SAMPLE_HABITS,
	SAMPLE_TRADES,
	sumOf,
	tradesIn,
	withoutHabits,
} from "@/lib/landing-sample";
import { brokenRulesOf } from "@/lib/risk-rule-evaluation";

const VIEW = 800;

describe("the progress of a scene", () => {
	it("plays a pinned scene while it stands still", () => {
		const at = (top: number) =>
			progressOf(ScrollPart.Pinned, { top, height: 2400, stage: 800 }, VIEW);
		expect([at(400), at(0), at(-800), at(-1600), at(-2000)]).toEqual([
			0, 0, 0.5, 1, 1,
		]);
	});

	it("waits for the end of a stage that is higher than the window", () => {
		const at = (top: number) =>
			progressOf(ScrollPart.Pinned, { top, height: 2400, stage: 1000 }, VIEW);
		expect([at(0), at(-200), at(-1600)]).toEqual([0, 0, 1]);
	});

	it("finishes a scene that does not stand still when it is in the middle", () => {
		const at = (part: ScrollPart, top: number) =>
			progressOf(part, { top, height: 400, stage: 400 }, VIEW);
		for (const part of [ScrollPart.Enter, ScrollPart.Pinned, ScrollPart.Whole])
			expect([at(part, 800), at(part, 200)]).toEqual([0, 1]);
	});

	it("follows a scene from the top of the page until it is gone", () => {
		const at = (top: number) =>
			progressOf(ScrollPart.Leave, { top, height: 1000, stage: VIEW }, VIEW);
		expect([at(0), at(-500), at(-1000)]).toEqual([0, 0.5, 1]);
	});
});

describe("the sample trader", () => {
	it("has one total in the trades, the strip and the habits", () => {
		const total = sumOf(SAMPLE_TRADES);
		expect(sumOf(tradesIn(SAMPLE_DAYS))).toBe(total);
		expect(withoutHabits([])).toMatchObject({ actual: total, without: total });
		// The account in "Log trade" started with 10,000.
		expect(PLAN.balance).toBe(10_000 + total);
	});

	it("shows habits that each lost money, the largest loss first", () => {
		const totals = SAMPLE_HABITS.map(({ total }) => total);
		expect(totals.every((total) => total < 0)).toBe(true);
		expect(totals).toEqual([...totals].sort((a, b) => a - b));
	});
});

it("the plan breaks one more rule as its size grows", () => {
	const broken = (lots: number) => brokenRulesOf(checkPlan(lots).outcomes);
	expect([0.05, 0.15, 0.22].map((lots) => broken(lots).length)).toEqual([
		0, 1, 2,
	]);
});
