import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runDailyJob } from "@/broker/scheduled-sync";
import { syncConnection } from "@/broker/sync";
import { staleConnectionIds } from "@/db/broker-connections";
import { removeExpiredTrades } from "@/db/trade-removal";
import { Route } from "@/routes/api/cron/broker-sync";

vi.mock("@/db/broker-connections", () => ({ staleConnectionIds: vi.fn() }));
vi.mock("@/db/trade-removal", () => ({ removeExpiredTrades: vi.fn() }));
vi.mock("@/broker/sync", () => ({ syncConnection: vi.fn() }));

const REMOVED = { removed: 2, failed: 0, left: 0 };

const call = (token: string) => {
	const handlers = Route.options.server?.handlers as unknown as {
		GET: (options: { request: Request }) => Promise<Response>;
	};
	return handlers.GET({
		request: new Request("http://localhost/api/cron/broker-sync", {
			headers: { authorization: `Bearer ${token}` },
		}),
	});
};

beforeEach(() => {
	vi.stubEnv("CRON_SECRET", "invented");
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	vi.mocked(staleConnectionIds).mockResolvedValue([1, 2]);
	vi.mocked(syncConnection).mockResolvedValue({ error: null } as never);
	vi.mocked(removeExpiredTrades).mockResolvedValue(REMOVED);
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	vi.clearAllMocks();
});

describe("the daily job", () => {
	it("syncs the brokers and removes the old deleted trades", async () => {
		const response = await call("invented");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			synced: 2,
			failed: 0,
			left: 0,
			trades: REMOVED,
		});
	});

	it("does nothing without the secret", async () => {
		expect((await call("wrong")).status).toBe(401);
		expect(removeExpiredTrades).not.toHaveBeenCalled();
		expect(staleConnectionIds).not.toHaveBeenCalled();
	});

	it("removes the trades when the broker sync fails", async () => {
		vi.mocked(staleConnectionIds).mockRejectedValue(new Error("no database"));
		expect(await runDailyJob()).toEqual({
			isComplete: false,
			report: { error: "sync", trades: REMOVED },
		});
		expect((await call("invented")).status).toBe(500);
	});

	it("syncs the brokers when the removal fails", async () => {
		vi.mocked(removeExpiredTrades).mockRejectedValue(new Error("no database"));
		expect(await runDailyJob()).toEqual({
			isComplete: false,
			report: { synced: 2, failed: 0, left: 0, trades: { error: "removal" } },
		});
	});
});
