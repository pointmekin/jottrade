import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { Client } from "pg";
import { FAKE_API_KEY, FAKE_PRIVATE_KEY } from "../scripts/verify/fake-exness";
import { EMPTY_CHALLENGE } from "../src/lib/challenge-form";
import { expect, open, SEED_PASSWORD } from "./support";

export const PHONE = { width: 390, height: 844 };
/** The amounts that `signUpWithEverything` saves, for a place that shows one without a symbol. */
const SAVED_AMOUNTS = [
	"9,?111.11",
	"8,?222.22",
	"7,?333.33",
	"6,?444.44",
	"5,?555.55",
	"4,?666.66",
	"377.77",
	String.raw`\b11\.11\b`,
	String.raw`\b22\.22\b`,
];
/** A price has no currency symbol, so it does not match. */
export const AMOUNT = new RegExp(
	[String.raw`[$€£¥฿]\s?\d`, ...SAVED_AMOUNTS].join("|"),
);
export const DOTS = "••••";

type Ids = { closed: number; open: number; account: number; strategy: number };
type SignedInPage = {
	/** The files in `src/routes/_authenticated/` that the address renders. */
	files: string[];
	path: (ids: Ids) => string;
	/** The page shows amounts when the switch is off. */
	hasAmounts?: boolean;
};

export const PAGES: SignedInPage[] = [
	{
		files: ["route", "home", "dashboard"],
		path: () => "/dashboard?period=all",
		hasAmounts: true,
	},
	{
		files: ["trades", "journal"],
		path: ({ closed }) => `/journal?period=all&trade=${closed}`,
		hasAmounts: true,
	},
	{
		files: ["trades_.$tradeId", "journal_.$tradeId"],
		path: ({ closed }) => `/journal/${closed}`,
		hasAmounts: true,
	},
	{
		files: ["trades_.$tradeId"],
		path: ({ open }) => `/trades/${open}`,
		hasAmounts: true,
	},
	{
		files: ["calendar"],
		path: () => "/calendar?year=2026&month=2",
		hasAmounts: true,
	},
	{
		files: ["insights", "insights.index", "insights.performance"],
		path: () => "/insights?period=all",
		hasAmounts: true,
	},
	{
		files: ["insights.habits"],
		path: () => "/insights/habits?period=all",
		hasAmounts: true,
	},
	{
		files: ["insights.strategies", "strategies"],
		path: ({ strategy }) => `/strategies?period=all&strategy=${strategy}`,
		hasAmounts: true,
	},
	{
		files: ["insights.rules"],
		path: () => "/insights/rules?period=all",
		hasAmounts: true,
	},
	{ files: ["reviews"], path: () => "/reviews?period=all", hasAmounts: true },
	{
		files: ["reviews"],
		path: ({ account }) =>
			`/reviews?kind=DAILY&day=2026-02-10&account=${account}`,
		hasAmounts: true,
	},
	{
		files: ["reviews"],
		path: ({ account }) =>
			`/reviews?kind=WEEKLY&start=2026-02-09&account=${account}`,
		hasAmounts: true,
	},
	{
		files: ["reviews_.catch-up"],
		path: () => "/reviews/catch-up",
		hasAmounts: true,
	},
	{ files: ["settings", "settings.index"], path: () => "/settings" },
	{
		files: ["settings.accounts"],
		path: ({ account }) =>
			`/settings/accounts?entries=funding&account=${account}`,
		hasAmounts: true,
	},
	{
		files: ["settings.accounts"],
		path: ({ account }) =>
			`/settings/accounts?entries=adjustments&account=${account}`,
		hasAmounts: true,
	},
	{
		files: ["settings.accounts_.challenge"],
		path: ({ account }) =>
			`/settings/accounts/challenge?account=${account}&limits=${encodeURIComponent(
				JSON.stringify({
					...EMPTY_CHALLENGE,
					startingBalance: "10000",
					dailyLoss: "500",
					overallLossLimit: "1000",
					profitTarget: "800",
				}),
			)}`,
		hasAmounts: true,
	},
	{ files: ["settings.brokers"], path: () => "/settings/brokers" },
	{ files: ["settings.rules"], path: () => "/settings/rules" },
	{ files: ["settings.sessions"], path: () => "/settings/sessions" },
	{ files: ["settings.symbols"], path: () => "/settings/symbols" },
	{ files: ["settings.templates"], path: () => "/settings/templates" },
	{ files: ["settings.tags"], path: () => "/settings/tags" },
	{ files: ["settings.reviews"], path: () => "/settings/reviews" },
	{ files: ["settings.appearance"], path: () => "/settings/appearance" },
	{
		files: ["settings.data"],
		path: () => "/settings/data",
		hasAmounts: true,
	},
	{ files: ["settings.security", "profile"], path: () => "/profile" },
];

/**
 * A new user with the trades of the seed, an amount in each limit, entries, a
 * deleted trade and an Exness position with a floating result.
 */
export async function signUpWithEverything(page: Page): Promise<Ids> {
	const email = `hidden-${randomUUID()}@jottrade.test`;
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Hidden Amounts", email, password: SEED_PASSWORD },
	});
	expect(response.ok(), `sign up ${email}`).toBe(true);
	const database = new Client({
		connectionString: process.env.VERIFY_DATABASE_URL,
	});
	await database.connect();
	const one = async (text: string, values: unknown[]) =>
		(await database.query(text, values)).rows[0];
	const { id: account, user_id: user } = await one(
		`UPDATE portfolios SET name = 'Hidden Main', review_timezone = 'UTC', review_week_starts_on = 1,
			starting_balance = 9111.11, overall_loss_limit = 8222.22, profit_target = 7333.33
		 WHERE user_id = (SELECT id FROM "user" WHERE email = $1) RETURNING id, user_id`,
		[email],
	);
	const { id: strategy } = await one(
		`INSERT INTO strategies (user_id, name, criteria)
		 SELECT $1, name, criteria FROM strategies WHERE id = 1 RETURNING id`,
		[user],
	);
	await database.query(
		`INSERT INTO trades (user_id, portfolio_id, symbol, side, status, quantity, entry_price, exit_price, entry_date, exit_date,
			fees, net_pnl, return_percent, target_price, initial_stop_price, initial_target_price, initial_risk_amount,
			initial_risk_percent, initial_risk_snapshot, mistake, setup_id)
		 SELECT $1, $2, symbol, side, status, quantity, entry_price, exit_price, entry_date, exit_date,
			fees, net_pnl, return_percent, target_price, initial_stop_price, initial_target_price, initial_risk_amount,
			initial_risk_percent, initial_risk_snapshot, CASE WHEN net_pnl < 0 THEN 'FOMO' END, $3
		 FROM trades WHERE portfolio_id = 1 AND deleted_at IS NULL AND grouped_into_id IS NULL`,
		[user, account, strategy],
	);
	await database.query(
		`INSERT INTO trades (user_id, portfolio_id, symbol, side, status, entry_date, exit_date, net_pnl, deleted_at)
		 VALUES ($1, $2, 'BINNED', 'LONG', 'CLOSED', '2026-02-10 08:00', '2026-02-10 09:00', 6444.44, now()),
			($1, $2, 'TODAY', 'LONG', 'CLOSED', now()::timestamp - interval '1 minute', now()::timestamp, -5555.55, NULL)`,
		[user, account],
	);
	await database.query(
		`INSERT INTO cash_flows (user_id, portfolio_id, amount, kind, occurred_at)
		 VALUES ($1, $2, 4666.66, 'DEPOSIT', '2026-01-02'), ($1, $2, -377.77, 'ADJUSTMENT', '2026-02-10 08:00')`,
		[user, account],
	);
	await database.query(
		`INSERT INTO risk_rule_versions (user_id, portfolio_id, version, rules, timezone, day_ends_at, effective_from)
		 VALUES ($1, $2, 1, '{"v":1,"maxTradeRiskAmount":"11.11","dailyLoss":{"unit":"amount","value":"22.22"},"maxTradesPerDay":2}', 'UTC', 0, '2026-01-01')`,
		[user, account],
	);
	await open(page, "/settings/brokers");
	await expect(page.getByText("Hidden Main").first()).toBeVisible();
	await page.getByRole("button", { name: "Connect Exness" }).click();
	const dialog = page.getByRole("dialog", { name: "Connect Exness" });
	await dialog.getByLabel("Exness account number").fill("70000001");
	await dialog.getByLabel("API key").fill(FAKE_API_KEY);
	await dialog.getByLabel("Private signing key").fill(FAKE_PRIVATE_KEY);
	await dialog.getByRole("combobox", { name: "Save trades to" }).click();
	await page.getByRole("option", { name: /Hidden Main/ }).click();
	await dialog.getByRole("button", { name: "Connect and sync" }).click();
	await expect(dialog).toBeHidden();
	const { id: closed } = await one(
		`SELECT id FROM trades WHERE portfolio_id = $1 AND initial_risk_amount IS NOT NULL AND status = 'CLOSED'
		 ORDER BY exit_date DESC LIMIT 1`,
		[account],
	);
	const { id: openTrade } = await one(
		`SELECT id FROM trades WHERE portfolio_id = $1 AND broker_source IS NOT NULL AND status = 'OPEN' LIMIT 1`,
		[account],
	);
	await database.end();
	return { closed, open: openTrade, account, strategy };
}

/** Records each amount that is in the document at any moment, from the first element on. A change is seen before it is painted. */
export async function recordAmounts(page: Page) {
	await page.addInitScript((source) => {
		const amount = new RegExp(source);
		const NOT_SHOWN = "html, head, head *, body, script, style";
		const ATTRIBUTES = [
			"aria-label",
			"aria-valuetext",
			"aria-description",
			"title",
			"alt",
			"placeholder",
		];
		const textsOf = (element: Element) => {
			const texts = ATTRIBUTES.map((name) => element.getAttribute(name) ?? "");
			// The children can split an amount, so the text of the parent counts.
			if ([...element.childNodes].some(({ nodeType }) => nodeType === 3))
				texts.push(element.textContent ?? "");
			if (element instanceof HTMLInputElement) texts.push(element.value);
			return texts;
		};
		const read = (root: Element) =>
			[root, ...root.querySelectorAll("*")]
				.filter((element) => !element.matches(NOT_SHOWN))
				.flatMap(textsOf)
				.concat(document.title)
				.filter((text) => amount.test(text));
		const seen = new Set<string>();
		Object.assign(window, {
			readAmounts: () => read(document.body),
			seenAmounts: seen,
			isQuiet: () => requests === 0 && performance.now() - changedAt > 500,
		});
		let requests = 0;
		let changedAt = performance.now();
		const send = window.fetch;
		window.fetch = async (...request) => {
			requests += 1;
			try {
				return await send(...request);
			} finally {
				requests -= 1;
				changedAt = performance.now();
			}
		};
		new MutationObserver((changes) => {
			changedAt = performance.now();
			const changed = new Set(
				changes.map(({ target }) =>
					target instanceof Element ? target : target.parentElement,
				),
			);
			for (const element of changed)
				if (element) for (const text of read(element)) seen.add(text);
		}).observe(document, {
			subtree: true,
			childList: true,
			characterData: true,
			attributes: true,
		});
	}, AMOUNT.source);
}

type Recorder = {
	readAmounts: () => string[];
	seenAmounts: Set<string>;
	isQuiet: () => boolean;
};
export const amountsNow = (page: Page) =>
	page.evaluate(() => (window as unknown as Recorder).readAmounts());
export const amountsSeen = (page: Page) =>
	page.evaluate(() => [...(window as unknown as Recorder).seenAmounts]);

/** The page is complete: no part waits for data, and nothing changes. It needs `recordAmounts`. */
export async function settle(page: Page) {
	const loading = page.locator('[data-slot="skeleton"]');
	await expect(async () => {
		// Some parts load when they come into view.
		await loading
			.first()
			.scrollIntoViewIfNeeded({ timeout: 500 })
			.catch(() => {});
		expect(await loading.count()).toBe(0);
		expect(
			await page.evaluate(() => (window as unknown as Recorder).isQuiet()),
		).toBe(true);
	}).toPass({ timeout: 15_000 });
}

/** With Find or ask, because it opens over every page at every width. */
export async function setHidden(page: Page, isHidden: boolean) {
	const name = isHidden ? "Hide amounts" : "Show amounts";
	await page.keyboard.press("ControlOrMeta+k");
	await page.getByRole("combobox", { name: "Find or ask" }).fill(name);
	await page.getByRole("option", { name }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
}
