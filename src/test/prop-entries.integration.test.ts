import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AccountEntryKind } from "@/lib/account-entry";
import { OverallLimitKind, OverallLimitStop } from "@/lib/overall-limit";
import { PropEntryKind, propTotals } from "@/lib/prop-entry";
import { ReviewKind } from "@/lib/review";
import { askServer, needsOf } from "./ai-request";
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

// Seed facts from scripts/db/seed-accounts.ts.
const ALICE = "seed-alice";
const BOB = "seed-bob";
const MAIN = 1;
const PROP = 2;
const LIMITS = {
	startingBalance: "50000",
	overallLossLimit: "5000",
	profitTarget: "4000",
};
const NO_LIMITS = {
	startingBalance: "",
	overallLossLimit: "",
	profitTarget: "",
};
const FEE = {
	portfolioId: PROP,
	kind: PropEntryKind.ChallengeFee,
	occurredOn: "2026-08-03",
	amount: 300,
	currency: "USD",
	note: "Phase 1, 50K",
};
const CHANGING_KEYS = new Set(["now", "exportedAt", "fileName"]);

const stable = (value: unknown) =>
	JSON.parse(
		JSON.stringify(value ?? null, (key, item) =>
			CHANGING_KEYS.has(key) ? undefined : item,
		),
	);

describe.skipIf(!process.env.VERIFY_DATABASE_URL)(
	"fees and payouts of a prop account",
	() => {
		let fixture: BinFixture;
		let prop: typeof import("@/server/propEntryActions");
		let accounts: typeof import("@/server/portfolioActions");
		let connectionId = "";

		const setLimits = (id: number, limits: typeof LIMITS) =>
			accounts.updateAccount({ data: { id, ...limits } });
		const clear = () => fixture.db.delete(fixture.schema.propEntries);
		const archived = async () => {
			const { exportArchive } = await import("@/server/exportActions");
			return JSON.parse((await exportArchive()).json);
		};

		beforeAll(async () => {
			vi.useFakeTimers({
				toFake: ["Date"],
				now: new Date("2026-08-07T12:00Z"),
			});
			fixture = await openBinFixture(session);
			prop = await import("@/server/propEntryActions");
			accounts = await import("@/server/portfolioActions");
			session.userId = ALICE;
			await setLimits(PROP, LIMITS);
		});
		afterAll(async () => {
			const { db, schema, orm } = fixture;
			await clear();
			session.userId = ALICE;
			await setLimits(PROP, NO_LIMITS);
			if (connectionId)
				await db
					.delete(schema.aiConnections)
					.where(orm.eq(schema.aiConnections.id, connectionId));
			await fixture.close();
			vi.useRealTimers();
		});

		/** Every row of every other table. */
		async function otherTables() {
			const { db, orm } = fixture;
			const { rows } = await db.execute<{ name: string }>(
				orm.sql`select tablename as name from pg_tables where schemaname = 'public' and tablename <> 'prop_entries' order by 1`,
			);
			const tables: Record<string, unknown> = {};
			for (const { name } of rows)
				tables[name] = (
					await db.execute(
						orm.sql`select to_jsonb(t) as row from ${orm.sql.identifier(name)} t order by 1`,
					)
				).rows;
			return stable(tables);
		}

		async function readAccount(portfolioId: number) {
			const home = await import("@/server/homeActions");
			const calendar = await import("@/server/calendarActions");
			const { getAnalytics } = await import("@/server/getAnalytics");
			const { getAdvancedAnalytics } = await import(
				"@/server/getAdvancedAnalytics"
			);
			const insights = await import("@/server/getInsights");
			const rules = await import("@/server/riskRuleActions");
			const reviews = await import("@/server/reviewActions");
			const { getTrades } = await import("@/server/getTrades");
			const { getCashFlows } = await import("@/server/cashFlowActions");
			const { exportTradesCsv } = await import("@/server/exportActions");
			const data = { portfolioId, timeZone: "UTC" };
			const month = {
				...data,
				year: 2026,
				month: 7,
				from: "2026-08-01",
				to: "2026-09-01",
			};
			return {
				today: await home.getHomeToday({ data }),
				homeTrades: await home.getHomeTrades({ data }),
				positions: await home.getOpenPositions({ data }),
				trades: await getTrades({ data: { ...data, page: 1 } }),
				funding: await getCashFlows({ data }),
				analytics: await getAnalytics({ data }),
				advanced: await getAdvancedAnalytics({ data }),
				performance: await insights.getPerformanceInsights({ data }),
				habits: await insights.getHabitInsights({ data }),
				ruleInsights: await rules.getRuleInsights({ data }),
				ruleCompliance: await rules.getRuleCompliance({ data }),
				ruleContext: await rules.getRuleContext({
					data: { portfolioId, entryDate: "2026-08-07T11:00:00.000Z" },
				}),
				calendar: await calendar.getCalendarData({ data: month }),
				days: await calendar.getDailyResults({
					data: { ...data, to: "2026-09-01" },
				}),
				review: await reviews.getReviewPeriod({
					data: { portfolioId, kind: ReviewKind.Weekly, start: "2026-08-03" },
				}),
				csv: await exportTradesCsv({ data }),
			};
		}

		async function aiAnswers() {
			const connection = {
				id: connectionId,
				userId: ALICE,
				timeZone: "UTC",
				readsNotes: true,
			};
			const { tools } = await askServer(connection, "tools/list");
			const { rows } = await fixture.db.execute<{ id: number }>(
				fixture.orm
					.sql`select id from trades where portfolio_id = ${PROP} order by id limit 1`,
			);
			const answers: Record<string, unknown> = {};
			for (const { name } of tools) {
				const answer = await askServer(connection, "tools/call", {
					name,
					arguments:
						name === "list_accounts"
							? {}
							: { ...needsOf(name, rows[0].id), account: PROP },
				});
				expect(answer.isError, name).not.toBe(true);
				answers[name] = answer;
			}
			expect(Object.keys(answers).length).toBeGreaterThanOrEqual(9);
			return answers;
		}

		async function readJournal(): Promise<Record<string, unknown>> {
			const { getAnalytics } = await import("@/server/getAnalytics");
			const { getOnboarding } = await import("@/server/onboardingActions");
			const archive = await archived();
			delete archive.propEntries;
			delete archive.counts;
			return stable({
				accounts: await accounts.getAccounts(),
				onboarding: await getOnboarding(),
				currencyUse: await accounts.getCurrencyUse({
					data: { id: PROP, currency: "EUR" },
				}),
				main: await readAccount(MAIN),
				prop: await readAccount(PROP),
				together: await getAnalytics({
					data: {
						portfolioId: { currency: "USD", ids: [MAIN, PROP] },
						timeZone: "UTC",
					},
				}),
				ai: await aiAnswers(),
				archive,
			});
		}

		it("changes no balance, result, limit, insight, AI answer or other row", async () => {
			const { db, schema, orm } = fixture;
			const { createConnection } = await import("@/ai/connections");
			connectionId = await createConnection({
				userId: ALICE,
				clientId: "prop-test",
				name: "Prop test",
				timeZone: "UTC",
				readsNotes: true,
				accountIds: [MAIN, PROP],
			});
			// An AI answer writes when the tool was last used, so the first one comes before the comparison.
			await aiAnswers();
			const before = await readJournal();
			const rows = await otherTables();

			const entries = [
				FEE,
				{ ...FEE, kind: PropEntryKind.Reset, amount: 99.99 },
				{ ...FEE, kind: PropEntryKind.OtherFee, amount: 12, currency: "EUR" },
				{ ...FEE, kind: PropEntryKind.Refund, amount: 300 },
				{ ...FEE, kind: PropEntryKind.Payout, amount: 1_234_567.89 },
			];
			for (const data of entries) await prop.addPropEntry({ data });
			expect(await prop.getPropEntries()).toHaveLength(entries.length);
			expect(await otherTables()).toEqual(rows);
			expect(await readJournal()).toEqual(before);

			// The control: a withdrawal of the same size changes these reads, so the comparison can fail.
			const [withdrawal] = await db
				.insert(schema.cashFlows)
				.values({
					userId: ALICE,
					portfolioId: PROP,
					occurredAt: new Date("2026-08-03T00:00Z"),
					amount: "-300",
					kind: AccountEntryKind.Withdrawal,
				})
				.returning({ id: schema.cashFlows.id });
			try {
				const changed = await readJournal();
				const calculated = (journal: typeof before) => ({
					...journal,
					analytics: (journal.prop as Record<string, unknown>).analytics,
				});
				const [now, then] = [calculated(changed), calculated(before)];
				for (const name of ["accounts", "analytics", "together", "ai"] as const)
					expect(now[name as keyof typeof now], name).not.toEqual(
						then[name as keyof typeof then],
					);
			} finally {
				await db
					.delete(schema.cashFlows)
					.where(orm.eq(schema.cashFlows.id, withdrawal.id));
			}
		});

		it("leaves the lowest balance of a limit that moves up where the trades put it", async () => {
			await clear();
			await fixture.newUser();
			try {
				const { getHomeToday } = await import("@/server/homeActions");
				const { lowestBalance, overallRoom } = await import(
					"@/lib/prop-limits"
				);
				const account = await accounts.createAccount({
					data: {
						name: "Moving limit",
						description: "",
						kind: "DEMO",
						currency: "USD",
						timeZone: "UTC",
						...LIMITS,
						overallLossLimit: "2000",
						overallLimitKind: OverallLimitKind.Trailing,
						overallLimitStop: OverallLimitStop.Start,
					},
				});
				const closeOn = (day: string, netPnl: string) =>
					fixture.newTrade(
						{
							entryDate: new Date(`${day}T08:00Z`),
							exitDate: new Date(`${day}T10:00Z`),
							netPnl,
						},
						account.id,
					);
				const limitNow = async () => {
					const { overall } = await getHomeToday({
						data: { portfolioId: account.id, timeZone: "UTC" },
					});
					if (!overall) throw new Error("The account has no limits.");
					return {
						lowest: lowestBalance(overall)?.balance,
						room: overallRoom(overall),
					};
				};
				await closeOn("2026-08-03", "1000");
				await closeOn("2026-08-04", "-600");
				const before = {
					lowest: 49_000,
					room: { kind: "room", room: 1_400 },
				};
				expect(await limitNow()).toEqual(before);
				// On the best day, and on a day of its own.
				for (const entry of [
					{ kind: PropEntryKind.ChallengeFee, occurredOn: "2026-08-03" },
					{ kind: PropEntryKind.Payout, occurredOn: "2026-08-05" },
				])
					await prop.addPropEntry({
						data: { ...FEE, ...entry, portfolioId: account.id, amount: 1_450 },
					});
				expect(await limitNow()).toEqual(before);
				// The control: a trade does move it.
				await closeOn("2026-08-05", "900");
				expect(await limitNow()).toEqual({
					lowest: 49_300,
					room: { kind: "room", room: 2_000 },
				});
			} finally {
				session.userId = ALICE;
			}
		});

		it("saves, edits, deletes and archives an entry, with its own currency", async () => {
			await clear();
			const { id } = await prop.addPropEntry({ data: FEE });
			expect(await prop.getPropEntries()).toEqual([{ ...FEE, id }]);
			const edited = {
				id,
				kind: PropEntryKind.Payout,
				occurredOn: "2026-08-04",
				amount: 450.5,
				currency: "EUR",
			};
			await prop.updatePropEntry({ data: edited });
			const saved = { ...edited, portfolioId: PROP, note: null };
			expect(await prop.getPropEntries()).toEqual([saved]);
			const archive = await archived();
			expect(archive.propEntries).toMatchObject([
				{ ...saved, amount: "450.50" },
			]);
			expect(archive.propEntries[0]).not.toHaveProperty("userId");
			expect(archive.counts.propEntries).toBe(1);

			await prop.deletePropEntry({ data: { id } });
			expect(await prop.getPropEntries()).toEqual([]);
			await expect(prop.deletePropEntry({ data: { id } })).rejects.toThrow(
				"This entry was removed",
			);
			await expect(prop.updatePropEntry({ data: edited })).rejects.toThrow(
				"This entry was removed",
			);
		});

		it("refuses an empty amount, a wrong sign and a day that is still to come", async () => {
			await clear();
			for (const wrong of [
				{ amount: 0 },
				{ amount: -5 },
				{ amount: 1.005 },
				{ occurredOn: "2026-08-09" },
				{ occurredOn: "0026-08-01" },
				{ occurredOn: "" },
				{ currency: "US" },
			])
				await expect(
					prop.addPropEntry({ data: { ...FEE, ...wrong } }),
				).rejects.toThrow();
			expect(await prop.getPropEntries()).toEqual([]);
		});

		it("is private: another user cannot read, add, edit or delete an entry", async () => {
			await clear();
			const { id } = await prop.addPropEntry({ data: FEE });
			const before = await prop.getPropEntries();
			session.userId = BOB;
			try {
				expect(await prop.getPropEntries()).toEqual([]);
				expect((await archived()).propEntries).toEqual([]);
				await expect(prop.addPropEntry({ data: FEE })).rejects.toThrow(
					"Account not found.",
				);
				await expect(
					prop.updatePropEntry({ data: { ...FEE, id, amount: 1 } }),
				).rejects.toThrow("This entry was removed");
				await expect(prop.deletePropEntry({ data: { id } })).rejects.toThrow(
					"This entry was removed",
				);
				session.userId = "";
				await expect(prop.getPropEntries()).rejects.toThrow("Unauthorized");
			} finally {
				session.userId = ALICE;
			}
			expect(await prop.getPropEntries()).toEqual(before);
		});

		it("belongs to a prop account, and survives when the trader clears the limits", async () => {
			await clear();
			await expect(
				prop.addPropEntry({ data: { ...FEE, portfolioId: MAIN } }),
			).rejects.toThrow("belong to a prop challenge account");
			await prop.addPropEntry({ data: FEE });
			const before = await prop.getPropEntries();
			await setLimits(PROP, NO_LIMITS);
			try {
				expect(await prop.getPropEntries()).toEqual(before);
				expect((await archived()).propEntries).toHaveLength(1);
				await expect(prop.addPropEntry({ data: FEE })).rejects.toThrow(
					"Add its limits first",
				);
			} finally {
				await setLimits(PROP, LIMITS);
			}
			expect(await prop.getPropEntries()).toEqual(before);
		});

		it("goes with its account, and the other account keeps its entries", async () => {
			await clear();
			await prop.addPropEntry({ data: FEE });
			const second = await accounts.createAccount({
				data: {
					name: "Second challenge",
					description: "",
					kind: "DEMO",
					currency: "USD",
					...LIMITS,
				},
			});
			await prop.addPropEntry({
				data: { ...FEE, portfolioId: second.id, amount: 200 },
			});
			expect(propTotals(await prop.getPropEntries())[0].paid).toBe(500);
			await accounts.deleteAccount({
				data: { id: second.id, confirmName: second.name },
			});
			expect(propTotals(await prop.getPropEntries())[0].paid).toBe(300);
		});

		it("is not for the sample account, whose money is invented", async () => {
			await fixture.newUser();
			try {
				const { openSampleAccount } = await import(
					"@/server/sampleAccountActions"
				);
				const { accountId } = await openSampleAccount({
					data: { timeZone: "UTC" },
				});
				await setLimits(accountId, LIMITS);
				await expect(
					prop.addPropEntry({ data: { ...FEE, portfolioId: accountId } }),
				).rejects.toThrow("belong to a prop challenge account");
			} finally {
				session.userId = ALICE;
			}
		});
	},
);
