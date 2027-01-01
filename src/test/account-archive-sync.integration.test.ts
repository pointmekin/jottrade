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
import { ACCOUNT_ARCHIVED } from "@/lib/account";
import { Broker } from "@/lib/broker";
import {
	FAKE_API_KEY,
	FAKE_PRIVATE_KEY,
	type FakeAccount,
	sampleAccount,
	startFakeExness,
} from "../../scripts/verify/fake-exness";
import { type BinFixture, openBinFixture } from "./trade-bin-fixture";

// Runs in `npm run verify` on the seeded database.
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));
vi.mock("@/broker/broker-error", () => import("./broker-error-mock"));

const DAY_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!process.env.VERIFY_DATABASE_URL)(
	"the broker sync of an archived account",
	() => {
		let fixture: BinFixture;
		let broker: typeof import("@/server/brokerActions");
		let archive: typeof import("@/server/accountArchiveActions");
		let scheduled: typeof import("@/broker/scheduled-sync");
		let account: FakeAccount;
		let exness: Awaited<ReturnType<typeof startFakeExness>>;

		beforeAll(async () => {
			fixture = await openBinFixture(session);
			broker = await import("@/server/brokerActions");
			archive = await import("@/server/accountArchiveActions");
			scheduled = await import("@/broker/scheduled-sync");
		});
		beforeEach(async () => {
			account = sampleAccount();
			exness = await startFakeExness(account);
			vi.stubEnv("EXNESS_API_URL", exness.url);
			await fixture.newUser();
			await fixture.newAccount();
		});
		afterEach(() => {
			exness.stop();
			vi.unstubAllEnvs();
		});
		afterAll(() => fixture.close());

		async function connect() {
			const id = await fixture.newAccount();
			const { connectionId } = await broker.connectBroker({
				data: {
					broker: Broker.Exness,
					apiKey: FAKE_API_KEY,
					privateKey: FAKE_PRIVATE_KEY,
					accountId: account.id,
					portfolioId: id,
				},
			});
			return { id, connectionId };
		}
		const sync = (connectionId: number) =>
			broker.syncBroker({ data: { connectionId } });
		const connectionRow = async (connectionId: number) => {
			const { brokerConnections } = fixture.schema;
			const [row] = await fixture.db
				.select()
				.from(brokerConnections)
				.where(fixture.orm.eq(brokerConnections.id, connectionId));
			return row;
		};
		const makeStale = (connectionId: number) => {
			const { brokerConnections } = fixture.schema;
			return fixture.db
				.update(brokerConnections)
				.set({ lastSyncedAt: new Date(Date.now() - 2 * DAY_MS) })
				.where(fixture.orm.eq(brokerConnections.id, connectionId));
		};
		const tradesOf = (id: number) =>
			fixture.db
				.select()
				.from(fixture.schema.trades)
				.where(fixture.orm.eq(fixture.schema.trades.portfolioId, id))
				.orderBy(fixture.schema.trades.id);

		it("does not run from the page or from the daily job, until it is in use again", async () => {
			const { id, connectionId } = await connect();
			const before = await tradesOf(id);
			expect(before.length).toBeGreaterThan(0);
			await makeStale(connectionId);
			await archive.archiveTradingAccount({ data: { id } });
			const row = await connectionRow(connectionId);
			expect(await sync(connectionId)).toMatchObject({
				error: ACCOUNT_ARCHIVED,
			});
			await scheduled.syncAllStale();
			expect(await connectionRow(connectionId)).toEqual(row);
			expect(await tradesOf(id)).toEqual(before);

			await archive.restoreTradingAccount({ data: { id } });
			await scheduled.syncAllStale();
			const again = await connectionRow(connectionId);
			expect(again.lastError).toBeNull();
			expect(again.lastSyncedAt?.getTime()).toBeGreaterThan(
				row.lastSyncedAt?.getTime() ?? 0,
			);
		});

		it("stops a sync that runs while the account goes to the archive, and leaves no error", async () => {
			const { id, connectionId } = await connect();
			const before = await tradesOf(id);
			account.deals.push({
				id: "7",
				time: new Date(Date.now() - 60 * 60 * 1000),
				type: "close",
				position: "9003",
				direction: "sell",
				symbol: "EURUSD",
				volume: "0.2",
				price: "1.105",
				profit: "20",
				commission: "0",
			});
			await makeStale(connectionId);
			account.answerDelayMs = 300;
			const running = sync(connectionId);
			await vi.waitFor(async () =>
				expect(
					(await connectionRow(connectionId)).syncStartedAt,
				).not.toBeNull(),
			);
			await archive.archiveTradingAccount({ data: { id } });
			expect(await running).toMatchObject({ error: ACCOUNT_ARCHIVED });
			expect(await tradesOf(id)).toEqual(before);
			expect(await connectionRow(connectionId)).toMatchObject({
				lastError: null,
				syncStartedAt: null,
			});

			account.answerDelayMs = undefined;
			await archive.restoreTradingAccount({ data: { id } });
			expect(await sync(connectionId)).toMatchObject({ error: null });
			expect(await tradesOf(id)).not.toEqual(before);
		});
	},
);
