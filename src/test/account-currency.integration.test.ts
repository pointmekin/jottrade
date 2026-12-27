// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AccountEntryKind } from "@/lib/account-entry";
import { ReviewKind } from "@/lib/review";
import { TradeSide, TradeStatus } from "@/lib/trade";
import { calculateRealizedR } from "@/lib/trade-risk";
import {
	type CurrencyFixture,
	currencyFixture,
	gold,
	share,
} from "./account-currency-fixture";

// Runs in `npm run verify` on the seeded database, as prop-limits.integration.test.ts.
const verifyUrl = process.env.VERIFY_DATABASE_URL;

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth", () => ({ requireUserId: async () => session.userId }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

let fixture: CurrencyFixture;

describe.skipIf(!verifyUrl)("the currency of an account", () => {
	let positions: typeof import("@/server/positionActions");
	let onboarding: typeof import("@/server/onboardingActions");
	let reviews: typeof import("@/db/reviews");
	let reviewWrites: typeof import("@/db/review-writes");
	let reviewQueue: typeof import("@/db/review-queue");

	beforeAll(async () => {
		fixture = await currencyFixture(verifyUrl, session);
		positions = await import("@/server/positionActions");
		onboarding = await import("@/server/onboardingActions");
		reviews = await import("@/db/reviews");
		reviewWrites = await import("@/db/review-writes");
		reviewQueue = await import("@/db/review-queue");
	});
	afterAll(() => fixture.cleanUp());

	it("changes on an empty account", async () => {
		const id = await fixture.newAccount();
		await fixture.change(id, "USD");
		expect(await fixture.currencyOf(id)).toBe("USD");
	});

	it("is fixed with trades and deposits, and the message counts them", async () => {
		const id = await fixture.newAccount();
		await fixture.log(id);
		await fixture.log(id);
		await fixture.deposit(id);
		await expect(fixture.change(id, "USD")).rejects.toThrow(
			"This account has 2 trades and 1 deposit in EUR, so its currency is fixed. For another currency, make a new account.",
		);
		await expect(
			onboarding.setupFirstAccount({
				data: {
					accountId: id,
					name: "Main",
					broker: "",
					currency: "USD",
					timezone: "UTC",
				},
			}),
		).rejects.toThrow("2 trades and 1 deposit");
		expect(await fixture.currencyOf(id)).toBe("EUR");

		// The other fields change, also when a form sends the same currency.
		await fixture.accounts.updateAccount({ data: { id, name: "Swing" } });
		await fixture.accounts.updateAccount({
			data: { id, currency: "EUR", startingBalance: "5000" },
		});
		expect((await fixture.accounts.getAccounts())[0]).toMatchObject({
			name: "Swing",
			startingBalance: "5000",
			currency: "EUR",
		});
	});

	const amounts: [string, (id: number) => Promise<unknown>, string][] = [
		["a deposit", (id) => fixture.deposit(id), "1 deposit"],
		[
			"a withdrawal",
			(id) => fixture.addEntry(id, AccountEntryKind.Withdrawal, -10),
			"1 other account entry",
		],
		[
			"a limit",
			(id) =>
				fixture.accounts.updateAccount({ data: { id, profitTarget: "800" } }),
			"prop challenge limits",
		],
		[
			"a rule with an amount",
			(id) =>
				fixture.rules.saveRiskRules({
					data: { portfolioId: id, rules: { maxTradeRiskAmount: "50" } },
				}),
			"trading rules with an amount",
		],
		[
			"a daily loss with an amount",
			(id) =>
				fixture.rules.saveRiskRules({
					data: {
						portfolioId: id,
						rules: { dailyLoss: { unit: "amount", value: "50" } },
					},
				}),
			"trading rules with an amount",
		],
	];
	it.each(amounts)("is fixed with only %s", async (_name, add, text) => {
		const id = await fixture.newAccount();
		await add(id);
		await expect(fixture.change(id, "USD")).rejects.toThrow(
			`This account has ${text} in EUR`,
		);
		expect(await fixture.currencyOf(id)).toBe("EUR");
		await fixture.change(id, "USD", true);
		expect(await fixture.currencyOf(id)).toBe("USD");
	});

	it("changes with rules that have no amount", async () => {
		const id = await fixture.newAccount();
		await fixture.rules.saveRiskRules({
			data: {
				portfolioId: id,
				rules: { maxTradesPerDay: 3, maxTradeRiskPercent: "1" },
			},
		});
		await fixture.change(id, "USD");
		expect(await fixture.currencyOf(id)).toBe("USD");
	});

	it("keeps each amount in a rename, and R is available again", async () => {
		const id = await fixture.newAccount();
		const tradeId = await fixture.log(id);
		await fixture.deposit(id);
		const before = await fixture.tradeRow(tradeId);
		expect(before).toMatchObject({ netPnl: "100.00", initialRiskAmount: "50" });

		await fixture.change(id, "USD", true);

		const after = await fixture.tradeRow(tradeId);
		const { initialRiskSnapshot, pnlCalculationSnapshot, ...amountsNow } =
			after;
		expect(before).toMatchObject(amountsNow);
		expect(initialRiskSnapshot).toEqual({
			...before.initialRiskSnapshot,
			accountCurrency: "USD",
			quoteCurrency: "USD",
		});
		expect(pnlCalculationSnapshot).toEqual({
			...before.pnlCalculationSnapshot,
			accountCurrency: "USD",
			quoteCurrency: "USD",
		});
		expect(calculateRealizedR(after, "USD")).toBe(2);
		expect((await fixture.accounts.getAccounts())[0].balance).toBe(1100);

		// A later edit calculates in the new currency and needs no rate.
		await fixture.trading.updateTrade({
			data: { id: tradeId, exitPrice: "120", expectedRevision: 0 },
		});
		expect((await fixture.tradeRow(tradeId)).netPnl).toBe("200.00");
	});

	it("keeps a finished review finished and its trades reviewed", async () => {
		const id = await fixture.newAccount();
		await fixture.log(id);
		const { userId } = session;
		const scope = {
			portfolioId: id,
			kind: ReviewKind.Daily,
			start: "2026-10-01",
		};
		const { fields } = await reviews.readReview(userId, scope);
		await reviewWrites.saveReview(userId, {
			...scope,
			expectedRevision: 0,
			fields: { ...fields, lesson: "Wait." },
			complete: true,
		});
		await fixture.change(id, "USD", true);
		const review = await reviews.readReview(userId, scope);
		expect(review.currency).toBe("USD");
		const [link] = review.tradeLinks;
		const [live] = review.sources.trades;
		expect(link.executionFingerprint).toBe(live.executionFingerprint);
		expect(link.snapshot).toEqual(live);
		expect(
			await reviewQueue.countReviewQueue({
				userId,
				portfolioId: id,
				openTrades: false,
			}),
		).toBe(0);
	});

	const calculated: [string, string, string, object][] = [
		[
			"a result and a risk with a rate",
			"EUR",
			"USD",
			{
				...gold,
				entryQuoteToAccountRate: "0.9",
				exitQuoteToAccountRate: "0.9",
			},
		],
		[
			"the price of the instrument",
			"EUR",
			"USD",
			{ ...gold, symbol: "EURUSD" },
		],
		["an instrument in dollars", "USD", "EUR", gold],
		[
			"only a risk",
			"EUR",
			"USD",
			{
				...gold,
				exitPrice: "",
				exitDate: "",
				entryQuoteToAccountRate: "0.9",
			},
		],
	];
	it.each(calculated)(
		"stops a rename when JotTrade calculated %s",
		async (_name, from, to, trade) => {
			const id = await fixture.newAccount(from);
			await fixture.log(id, {
				...trade,
				initialStopPrice: "95",
			});
			await fixture.log(id, { confirmedUnitQuoteCurrency: from });
			const use = await fixture.accounts.getCurrencyUse({
				data: { id, currency: to },
			});
			expect(use).toMatchObject({ trades: 2, calculatedTrades: 1 });
			await expect(fixture.change(id, to, true)).rejects.toThrow(
				`JotTrade calculated or converted the result or the risk of 1 trade in ${from}, so these amounts are not in ${to}.`,
			);
			expect(await fixture.currencyOf(id)).toBe(from);
		},
	);

	it("finds a conversion in fills, and in a result from before the snapshots", async () => {
		const id = await fixture.newAccount();
		const open = { ...gold, exitPrice: "", exitDate: "", initialStopPrice: "" };
		const withFills = await fixture.log(id, open);
		await positions.addExecution({
			data: {
				tradeId: withFills,
				expectedRevision: 0,
				kind: "exit",
				executedAt: share.exitDate,
				price: "110",
				quantity: "5",
				exitQuoteToAccountRate: "0.9",
			},
		});
		await fixture.db.insert(fixture.schema.trades).values({
			userId: session.userId,
			portfolioId: id,
			symbol: "EURUSD",
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			entryDate: new Date(share.entryDate),
			netPnl: "5",
		});
		await expect(fixture.change(id, "USD", true)).rejects.toThrow(
			"2 trades in EUR",
		);
	});

	it("goes back to the currency that the old results are in", async () => {
		const id = await fixture.newAccount("USD");
		const tradeId = await fixture.log(id, { ...gold, initialStopPrice: "95" });
		await fixture.forceCurrency(id, "EUR");
		await fixture.change(id, "USD", true);
		expect(await fixture.currencyOf(id)).toBe("USD");
		expect(calculateRealizedR(await fixture.tradeRow(tradeId), "USD")).toBe(2);
	});

	it("keeps an old result in dollars away from the other currency of the pair", async () => {
		const id = await fixture.newAccount("JPY");
		await fixture.db.insert(fixture.schema.trades).values({
			userId: session.userId,
			portfolioId: id,
			symbol: "EURUSD",
			side: TradeSide.Long,
			status: TradeStatus.Closed,
			entryDate: new Date(share.entryDate),
			netPnl: "5",
		});
		await expect(fixture.change(id, "EUR", true)).rejects.toThrow(
			"1 trade in JPY",
		);
		await fixture.change(id, "USD", true);
		expect(await fixture.currencyOf(id)).toBe("USD");
	});

	it("follows the broker on a synced account", async () => {
		const id = await fixture.newAccount();
		await fixture.connect(id, "EUR");
		for (const isRename of [false, true])
			await expect(fixture.change(id, "USD", isRename)).rejects.toThrow(
				"syncs with Exness in EUR, so it can only be in EUR",
			);
		await fixture.deposit(id);
		await fixture.forceCurrency(id, "USD");
		await expect(fixture.change(id, "GBP", true)).rejects.toThrow(
			"only be in EUR",
		);
		await fixture.change(id, "EUR");
		expect(await fixture.currencyOf(id)).toBe("EUR");
	});

	it("belongs to one user", async () => {
		const id = await fixture.newAccount();
		await fixture.newAccount();
		await expect(fixture.change(id, "USD", true)).rejects.toThrow(
			"Account not found.",
		);
		await expect(
			fixture.accounts.getCurrencyUse({ data: { id } }),
		).rejects.toThrow("Account not found.");
	});
});
