import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AiConnection } from "@/ai/connections";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import { SAMPLE_RULES, SAMPLE_TRADES } from "@/lib/sample-trades";
import { TradeStatus } from "@/lib/trade";
import { type BinFixture, openBinFixture } from "./trade-bin-fixture";

// Runs in `npm run verify` on the seeded database.
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

describe.skipIf(!process.env.VERIFY_DATABASE_URL)(
	"the sample account and the newer reads",
	() => {
		let fixture: BinFixture;
		let server: typeof import("@/ai/server");

		beforeAll(async () => {
			fixture = await openBinFixture(session);
			server = await import("@/ai/server");
		});
		afterAll(() => fixture.close());

		const press = async () => {
			const { openSampleAccount } = await import(
				"@/server/sampleAccountActions"
			);
			return (await openSampleAccount({ data: { timeZone: "UTC" } })).accountId;
		};

		async function ask(connection: AiConnection, method: string, params = {}) {
			const response = await server.answerRequest(
				new Request("https://jottrade.test/mcp", {
					method: "POST",
					headers: {
						"content-type": "application/json",
						accept: "application/json, text/event-stream",
						"mcp-protocol-version": "2025-06-18",
					},
					body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
				}),
				connection,
			);
			const text = await response.text();
			const line = text.split("\n").find((part) => part.startsWith("data: "));
			return JSON.parse(line?.slice("data: ".length) ?? text).result;
		}

		it("is refused by every AI tool, also when a connection has it", async () => {
			const own = await fixture.newTrade();
			const id = await press();
			const { db, schema, orm } = fixture;
			const [invented] = await db
				.select({ id: schema.trades.id })
				.from(schema.trades)
				.where(orm.eq(schema.trades.portfolioId, id));
			const { createConnection } = await import("@/ai/connections");
			const facts = {
				userId: session.userId,
				timeZone: "UTC",
				readsNotes: true,
			};
			const connection = {
				...facts,
				id: await createConnection({
					...facts,
					clientId: "test-tool",
					name: "Test tool",
					accountIds: [own.portfolioId],
				}),
			};
			await db
				.insert(schema.aiConnectionAccounts)
				.values({ connectionId: connection.id, portfolioId: id });

			const { tools } = await ask(connection, "tools/list");
			const names = tools.map(({ name }: { name: string }) => name);
			expect(names.length).toBeGreaterThanOrEqual(8);
			for (const name of names) {
				const call = (account: number, trade: number) =>
					ask(connection, "tools/call", {
						name,
						arguments: name === "list_accounts" ? {} : { account, trade },
					});
				const real = await call(own.portfolioId, own.id);
				expect(real.isError, name).not.toBe(true);
				const answer = await call(id, invented.id);
				if (name === "list_accounts") {
					const { accounts } = JSON.parse(answer.content[0].text);
					expect(accounts).toMatchObject([{ id: own.portfolioId }]);
				} else {
					expect(answer.isError, name).toBe(true);
					expect(answer.content[0].text).toContain("cannot read this account");
				}
			}
		});

		it("keeps the rule for a stop, and a new trade without a stop breaks it", async () => {
			await fixture.newUser();
			const id = await press();
			const { db, schema, orm } = fixture;
			await db
				.update(schema.riskRuleVersions)
				.set({ rules: { ...SAMPLE_RULES, requireStop: true } })
				.where(orm.eq(schema.riskRuleVersions.portfolioId, id));
			const { loadComplianceHistory } = await import(
				"@/db/risk-rule-compliance"
			);
			const { evaluateCompliance } = await import("@/lib/risk-rule-compliance");
			const stops = async () => {
				const history = await loadComplianceHistory(session.userId, id);
				if (!history) throw new Error("The sample has no rules.");
				return evaluateCompliance(history, {
					from: null,
					to: null,
				}).tallies.find(({ kind }) => kind === RiskRuleKind.RequiredStop);
			};
			const pass = SAMPLE_TRADES.length;
			expect(await stops()).toMatchObject({ pass, violated: 0, unknown: 0 });
			await fixture.createTrade({
				data: {
					portfolioId: id,
					symbol: "EURUSD",
					side: SAMPLE_TRADES[0].side,
					status: TradeStatus.Open,
					entryDate: new Date().toISOString(),
					entryPrice: "1.1",
					quantity: "0.1",
				},
			} as never);
			expect(await stops()).toMatchObject({ pass, violated: 1, unknown: 0 });
		});
	},
);
