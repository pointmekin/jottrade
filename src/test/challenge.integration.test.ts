import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { EMPTY_CHALLENGE } from "@/lib/challenge-form";
import { ChallengeOutcome, startsWith } from "@/lib/challenge-test";
import { OverallLimitKind, OverallLimitStop } from "@/lib/overall-limit";
import { checkTarget } from "../../scripts/db/target";

// `npm run verify` sets VERIFY_DATABASE_URL to a fresh, seeded jottrade_test_*
// database and DATABASE_URL to the same value.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const BOB = "seed-bob";
const MAIN = 1;
const EUR_SWING = 3;

const form = {
	...EMPTY_CHALLENGE,
	startingBalance: "10000",
	dailyLoss: "700",
	overallLossLimit: "1000",
	profitTarget: "800",
	minDays: "3",
};
const MOVING = {
	...form,
	overallLimitKind: OverallLimitKind.Trailing,
	overallLimitStop: OverallLimitStop.Never,
};
const ask = (portfolioId: number, limits = form) => ({
	data: { portfolioId, form: limits, timeZone: "UTC" },
});

describe.skipIf(!verifyUrl)("the test of a prop challenge", () => {
	beforeAll(() => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (
			!target.ok ||
			!target.database.startsWith("jottrade_test_") ||
			process.env.DATABASE_URL !== verifyUrl
		)
			throw new Error(
				"These tests need a disposable jottrade_test_* database.",
			);
		session.userId = ALICE;
	});

	/** Every row of the tables that a challenge is about. */
	const snapshot = async () => {
		const { db } = await import("@/db");
		const { rows } = await db.execute(
			sql`SELECT (SELECT md5(string_agg(t::text, '|' ORDER BY id)) FROM trades t) AS trades,
				(SELECT md5(string_agg(p::text, '|' ORDER BY id)) FROM portfolios p) AS accounts,
				(SELECT md5(string_agg(r::text, '|' ORDER BY r::text)) FROM risk_rule_versions r) AS rules`,
		);
		return rows;
	};

	it("counts each start, opens one with its trades, and writes nothing", async () => {
		const { getChallenge, getChallengeStart } = await import(
			"@/server/challengeActions"
		);
		const before = await snapshot();
		const { starts, dayCount, clock } = await getChallenge(ask(MAIN));
		expect(clock).toEqual({ timeZone: "America/New_York", dayEndsAt: 0 });
		expect(starts).toHaveLength(dayCount);
		for (const start of starts ?? []) {
			const detail = await getChallengeStart({
				data: { ...ask(MAIN).data, day: start.day },
			});
			expect(detail).toMatchObject(start);
			expect(detail?.days).toHaveLength(start.tradingDays);
			expect(detail?.days.at(-1)?.day).toBe(start.endDay);
			const total = detail?.days
				.flatMap(({ exits }) => exits)
				.reduce((sum, { amount }) => sum + (amount ?? 0), 0);
			expect(detail?.days.at(-1)?.balance).toBeCloseTo(10_000 + (total ?? 0));
		}
		expect(await snapshot()).toEqual(before);
	});

	it("gives other counts for a limit that moves", async () => {
		const { getChallenge } = await import("@/server/challengeActions");
		const hitsOf = async (limits: typeof form) =>
			startsWith(
				(await getChallenge(ask(MAIN, limits))).starts ?? [],
				ChallengeOutcome.OverallLimit,
			).length;
		expect(await hitsOf(MOVING)).toBeGreaterThan(await hitsOf(form));
	});

	it("gives no starts for few days, and uses only the chosen days", async () => {
		const { getChallenge, getChallengeStart } = await import(
			"@/server/challengeActions"
		);
		expect(await getChallenge(ask(EUR_SWING))).toMatchObject({
			starts: null,
			dayCount: 3,
		});
		const all = await getChallenge(ask(MAIN));
		const firstDay = all.starts?.[10].day ?? "";
		const part = await getChallenge(ask(MAIN, { ...form, from: firstDay }));
		expect(part).toMatchObject({ dayCount: all.dayCount - 10, firstDay });
		expect(part.starts).toEqual(all.starts?.slice(10));
		const one = ask(MAIN, { ...form, from: firstDay, to: firstDay }).data;
		expect(
			await getChallengeStart({ data: { ...one, day: firstDay } }),
		).toBeNull();
	});

	it("refuses the account of another user", async () => {
		const { getChallenge, getChallengeStart } = await import(
			"@/server/challengeActions"
		);
		session.userId = BOB;
		try {
			await expect(getChallenge(ask(MAIN))).rejects.toThrow(
				"Account not found.",
			);
			await expect(
				getChallengeStart({ data: { ...ask(MAIN).data, day: "2026-01-05" } }),
			).rejects.toThrow("Account not found.");
		} finally {
			session.userId = ALICE;
		}
	});
});
