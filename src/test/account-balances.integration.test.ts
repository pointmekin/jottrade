import { beforeAll, describe, expect, it, vi } from "vitest";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as tag-insights.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

describe.skipIf(!verifyUrl)("account balances on the seeded database", () => {
	let accounts: typeof import("@/server/portfolioActions");
	let analytics: typeof import("@/server/getAnalytics");

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error(
				"Isolation tests need a disposable jottrade_test_* database.",
			);
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		accounts = await import("@/server/portfolioActions");
		analytics = await import("@/server/getAnalytics");
	});

	it.each(["seed-alice", "seed-bob", "seed-erin", "seed-sam"])(
		"gives each account of %s the balance that Home shows",
		async (userId) => {
			session.userId = userId;
			const list = await accounts.getAccounts();
			expect(list.length).toBeGreaterThan(0);
			for (const account of list) {
				const { stats } = await analytics.getAnalytics({
					data: { portfolioId: account.id, timeZone: "Asia/Bangkok" },
				});
				expect([account.name, account.balance]).toEqual([
					account.name,
					stats.totalBalance,
				]);
			}
		},
	);

	it("keeps the accounts of two users apart", async () => {
		session.userId = "seed-alice";
		const alice = await accounts.getAccounts();
		session.userId = "seed-bob";
		const bob = await accounts.getAccounts();
		const main = alice.find((account) => account.name === "Main USD");
		expect(main?.balance).not.toBe(0);
		expect(bob.map((account) => account.id)).not.toContain(main?.id);
	});
});
