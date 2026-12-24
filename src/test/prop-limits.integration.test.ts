import { beforeAll, describe, expect, it, vi } from "vitest";
import { checkTarget } from "../../scripts/db/target";

// `npm run verify` sets VERIFY_DATABASE_URL to a fresh, seeded jottrade_test_*
// database and DATABASE_URL to the same value.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const ALICE = "seed-alice";
const BOB = "seed-bob";
const ALICE_ACCOUNT = 1;

describe.skipIf(!verifyUrl)("prop challenge limits", () => {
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
	});

	it("shows and changes the prop limits of an account only for its owner", async () => {
		const accounts = await import("@/server/portfolioActions");
		const { getHomeToday } = await import("@/server/homeActions");
		const { exportArchive } = await import("@/server/exportActions");
		const limits = {
			startingBalance: "98765.43",
			overallLossLimit: "9876.54",
			profitTarget: "7654.32",
		};
		const none = {
			startingBalance: null,
			overallLossLimit: null,
			profitTarget: null,
		};
		const data = { id: ALICE_ACCOUNT, ...limits };
		const today = { data: { portfolioId: ALICE_ACCOUNT, timeZone: "UTC" } };
		const own = async () =>
			(await accounts.getAccounts()).find(({ id }) => id === ALICE_ACCOUNT);
		session.userId = ALICE;
		expect(await own()).toMatchObject(none);
		expect((await getHomeToday(today)).overall).toBeNull();
		await accounts.updateAccount({ data });
		try {
			expect(await own()).toMatchObject(limits);
			expect((await getHomeToday(today)).overall).toMatchObject({
				startingBalance: 98765.43,
				lossLimit: 9876.54,
				profitTarget: 7654.32,
			});
			// An installed app from before the limits does not send them.
			await accounts.updateAccount({
				data: { id: ALICE_ACCOUNT, name: "Main USD" },
			});
			expect(await own()).toMatchObject(limits);
			const { json } = await exportArchive();
			for (const [key, value] of Object.entries(limits))
				expect(json).toContain(`"${key}":"${value}"`);

			session.userId = BOB;
			await expect(accounts.updateAccount({ data })).rejects.toThrow(
				"Account not found.",
			);
			await expect(getHomeToday(today)).rejects.toThrow("Account not found.");
			expect(JSON.stringify(await accounts.getAccounts())).not.toContain(
				limits.startingBalance,
			);
			expect((await exportArchive()).json).not.toContain(
				limits.startingBalance,
			);
		} finally {
			session.userId = ALICE;
			await accounts.updateAccount({
				data: {
					id: ALICE_ACCOUNT,
					startingBalance: "",
					overallLossLimit: "",
					profitTarget: "",
				},
			});
		}
		expect(await own()).toMatchObject(none);
		await expect(
			accounts.updateAccount({
				data: {
					id: ALICE_ACCOUNT,
					startingBalance: "1",
					overallLossLimit: "2",
				},
			}),
		).rejects.toThrow("not more than the starting balance");
	});
});
