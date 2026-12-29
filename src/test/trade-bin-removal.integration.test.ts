import { generateKeyPairSync } from "node:crypto";
import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { tradeObjectPrefix } from "@/lib/gcp";
import { type BinFixture, openBinFixture } from "./trade-bin-fixture";

// Runs in `npm run verify` on the seeded database.
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({
	requireUserId: async () => {
		if (!session.userId) throw new Error("Unauthorized");
		return session.userId;
	},
}));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const LIMIT_DAYS = 30;
const EMPTY_TOKEN = { access_token: "invented" };

/** A storage in memory behind `fetch`, with an invented key. */
function inventedStorage() {
	const files = new Set<string>();
	const state = { isDown: false };
	const { privateKey } = generateKeyPairSync("rsa", {
		modulusLength: 2048,
		privateKeyEncoding: { type: "pkcs8", format: "pem" },
		publicKeyEncoding: { type: "spki", format: "pem" },
	});
	vi.stubEnv("GCP_BUCKET_NAME", "invented-bucket");
	vi.stubEnv(
		"GCP_SERVICE_ACCOUNT_KEY",
		btoa(
			JSON.stringify({
				client_email: "invented@jottrade.test",
				private_key: privateKey,
			}),
		),
	);
	vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
		const url = new URL(input);
		if (url.pathname === "/token") return Response.json(EMPTY_TOKEN);
		if (state.isDown) return new Response("", { status: 503 });
		if (init?.method === "DELETE") {
			files.delete(decodeURIComponent(url.pathname.split("/o/")[1]));
			return new Response(null, { status: 204 });
		}
		const prefix = url.searchParams.get("prefix") ?? "";
		return Response.json({
			items: [...files]
				.filter((name) => name.startsWith(prefix))
				.map((name) => ({ name })),
		});
	});
	return { files, state };
}

describe.skipIf(!process.env.VERIFY_DATABASE_URL)(
	"the removal of trades from the bin",
	() => {
		let fixture: BinFixture;
		let removal: typeof import("@/db/trade-removal");
		let storage: ReturnType<typeof inventedStorage>;

		beforeAll(async () => {
			fixture = await openBinFixture(session);
			removal = await import("@/db/trade-removal");
		});
		beforeEach(() => {
			vi.spyOn(console, "error").mockImplementation(() => undefined);
			storage = inventedStorage();
		});
		afterEach(() => {
			vi.unstubAllGlobals();
			vi.unstubAllEnvs();
			vi.restoreAllMocks();
		});
		afterAll(() => fixture.close());

		/** A trade in the bin with two files, one of them without a link in the trade. */
		async function deletedTrade(days: number) {
			const { db, schema, orm } = fixture;
			const trade = await fixture.newTrade();
			const folder = tradeObjectPrefix(trade.userId, trade.id);
			const files = [`${folder}a.png`, `${folder}b.png`];
			for (const file of files) storage.files.add(file);
			await db
				.update(schema.trades)
				.set({ screenshots: [`https://files.test/${files[0]}`] })
				.where(orm.eq(schema.trades.id, trade.id));
			await fixture.remove(trade.id);
			await fixture.makeOlder(trade.id, days);
			return { id: trade.id, files };
		}
		const filesOf = ({ files }: { files: string[] }) =>
			files.filter((file) => storage.files.has(file)).length;

		it("removes a trade and all its files after 30 days, and no other trade", async () => {
			const live = await fixture.newTrade();
			const young = await deletedTrade(LIMIT_DAYS - 1);
			expect(await fixture.listed()).toEqual([young.id]);
			const old = await deletedTrade(LIMIT_DAYS);
			expect(await fixture.listed()).toEqual([]);

			expect(await removal.removeExpiredTrades()).toEqual({
				removed: 1,
				failed: 0,
				left: 0,
			});
			expect(await fixture.read(old.id)).toBeUndefined();
			expect(filesOf(old)).toBe(0);
			expect(await fixture.read(live.id)).toEqual(live);
			expect(await fixture.read(young.id)).toBeDefined();
			expect(filesOf(young)).toBe(2);
		});

		it("keeps the trade and tries again the next day when the files stay", async () => {
			const old = await deletedTrade(LIMIT_DAYS);
			storage.state.isDown = true;
			expect(await removal.removeExpiredTrades()).toMatchObject({
				removed: 0,
				failed: 1,
			});
			expect(await fixture.read(old.id)).toBeDefined();
			expect(filesOf(old)).toBe(2);
			await expect(fixture.restore(old.id)).rejects.toThrow("deleted for good");

			storage.state.isDown = false;
			expect(await removal.removeExpiredTrades()).toMatchObject({
				removed: 1,
				failed: 0,
			});
			expect(await fixture.read(old.id)).toBeUndefined();
			expect(filesOf(old)).toBe(0);
		});

		it("works without storage, and never forgets a trade that has files", async () => {
			const withFiles = await deletedTrade(LIMIT_DAYS);
			const plain = await fixture.newTrade();
			await fixture.remove(plain.id);
			await fixture.makeOlder(plain.id, LIMIT_DAYS);
			vi.stubEnv("GCP_BUCKET_NAME", "");

			expect(await removal.removeExpiredTrades()).toMatchObject({
				removed: 1,
				failed: 1,
			});
			expect(await fixture.read(plain.id)).toBeUndefined();
			expect(await fixture.read(withFiles.id)).toBeDefined();

			vi.stubEnv("GCP_BUCKET_NAME", "invented-bucket");
			await removal.removeExpiredTrades();
			expect(await fixture.read(withFiles.id)).toBeUndefined();
			expect(filesOf(withFiles)).toBe(0);
		});

		it("deletes now, and leaves the rest to the daily job when the files stay", async () => {
			const first = await deletedTrade(0);
			await fixture.removeForGood(first.id);
			expect(await fixture.read(first.id)).toBeUndefined();
			expect(filesOf(first)).toBe(0);

			const second = await deletedTrade(0);
			storage.state.isDown = true;
			await fixture.removeForGood(second.id);
			expect(await fixture.listed()).toEqual([]);
			await expect(fixture.restore(second.id)).rejects.toThrow(
				"deleted for good",
			);
			await expect(fixture.removeForGood(second.id)).rejects.toThrow(
				"not in Deleted trades",
			);
			storage.state.isDown = false;
			await removal.removeExpiredTrades();
			expect(await fixture.read(second.id)).toBeUndefined();
		});

		it("refuses to remove a trade that is not in the bin", async () => {
			const live = await fixture.newTrade();
			await expect(fixture.removeForGood(live.id)).rejects.toThrow(
				"not in Deleted trades",
			);
			expect(await fixture.read(live.id)).toEqual(live);
		});

		it("either restores a trade with its files or removes both", async () => {
			for (let round = 0; round < 10; round += 1) {
				const trade = await deletedTrade(LIMIT_DAYS - 1);
				const calls = [
					() => fixture.restore(trade.id),
					() => fixture.removeForGood(trade.id),
				];
				if (round % 2) calls.reverse();
				const results = await Promise.allSettled(calls.map((call) => call()));
				await removal.removeExpiredTrades();
				const stored = await fixture.read(trade.id);
				expect(
					results.filter(({ status }) => status === "fulfilled"),
				).toHaveLength(1);
				expect(filesOf(trade)).toBe(stored ? 2 : 0);
				if (stored) expect(stored.deletedAt).toBeNull();
			}
		});
	},
);
