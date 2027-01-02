import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ChartView } from "@/lib/chart-view";
import { checkTarget } from "../../scripts/db/target";

// Runs in `npm run verify` on the seeded database, as trading-sessions.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const TRADER = "chart-trader";
const OTHER_TRADER = "chart-other-trader";

describe.skipIf(!verifyUrl)("the saved choice of chart", () => {
	let db: typeof import("@/db").db;
	let schema: typeof import("@/db/schema");
	let orm: typeof import("drizzle-orm");
	let server: typeof import("@/server/chartPreferenceActions");

	beforeAll(async () => {
		const target = checkTarget({ ...process.env, DATABASE_URL: verifyUrl });
		if (!target.ok || !target.database.startsWith("jottrade_test_"))
			throw new Error("This test needs a disposable jottrade_test_* database.");
		if (process.env.DATABASE_URL !== verifyUrl)
			throw new Error("DATABASE_URL must equal VERIFY_DATABASE_URL.");
		({ db } = await import("@/db"));
		schema = await import("@/db/schema");
		orm = await import("drizzle-orm");
		server = await import("@/server/chartPreferenceActions");
		await db.insert(schema.user).values(
			[TRADER, OTHER_TRADER].map((id) => ({
				id,
				name: id,
				email: `${id}@jottrade.test`,
				emailVerified: true,
			})),
		);
	});

	afterAll(async () => {
		await db
			.delete(schema.user)
			.where(orm.inArray(schema.user.id, [TRADER, OTHER_TRADER]));
	});

	it("belongs to one trader, and the last choice replaces the one before", async () => {
		session.userId = TRADER;
		expect(await server.getChartView()).toBe(ChartView.JotTrade);
		await server.updateChartView({ data: { view: ChartView.TradingView } });
		expect(await server.getChartView()).toBe(ChartView.TradingView);

		session.userId = OTHER_TRADER;
		expect(await server.getChartView()).toBe(ChartView.JotTrade);

		session.userId = TRADER;
		await server.updateChartView({ data: { view: ChartView.JotTrade } });
		expect(await server.getChartView()).toBe(ChartView.JotTrade);
	});

	it("refuses a chart that does not exist, and a visitor", async () => {
		session.userId = TRADER;
		await expect(
			server.updateChartView({ data: { view: "other" as ChartView } }),
		).rejects.toThrow();
		session.userId = "";
		await expect(server.getChartView()).rejects.toThrow("Unauthorized");
	});
});
