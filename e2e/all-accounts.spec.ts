import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { Client } from "pg";
import {
	expect,
	expectHomeResult,
	expectListTotal,
	open,
	SEED_PASSWORD,
	SeedUser,
	signIn,
	test,
	tradePanel,
	tradeRow,
} from "./support";

// Bangkok until 05:00 and New York until 17:00: BKK and NYC close at the same
// moment, 11 March 01:00 in Bangkok, on two different trading days.
const ACCOUNTS = [
	{ name: "Bangkok", zone: "Asia/Bangkok", hour: 5, trade: ["BKK", 100] },
	{ name: "New York", zone: "America/New_York", hour: 17, trade: ["NYC", -30] },
	{ name: "Practice", kind: "DEMO", trade: ["DEMO", 1000] },
	{ name: "Euro", currency: "EUR", trade: ["EURO", 5000] },
] as const;
const CLOSED_AT = "2026-03-10 21:30";

type Account = {
	name: string;
	zone?: string;
	hour?: number;
	kind?: string;
	currency?: string;
	trade: readonly [string, number];
};

/** A new user, so no other spec reads or writes these accounts. */
async function signUpWithAccounts(page: Page, accounts: readonly Account[]) {
	const email = `all-accounts-${randomUUID()}@jottrade.test`;
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "All Accounts", email, password: SEED_PASSWORD },
	});
	expect(response.ok(), `sign up ${email}`).toBe(true);
	const database = new Client({
		connectionString: process.env.VERIFY_DATABASE_URL,
	});
	await database.connect();
	const {
		rows: [{ id: userId }],
	} = await database.query(`SELECT id FROM "user" WHERE email = $1`, [email]);
	await database.query("DELETE FROM portfolios WHERE user_id = $1", [userId]);
	for (const [index, account] of accounts.entries()) {
		const {
			rows: [{ id }],
		} = await database.query(
			`INSERT INTO portfolios (user_id, name, kind, currency, review_timezone, day_ends_at, is_default)
			 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
			[
				userId,
				account.name,
				account.kind ?? "REAL",
				account.currency ?? "USD",
				account.zone ?? "UTC",
				account.hour ?? 0,
				index === 0,
			],
		);
		const [symbol, netPnl] = account.trade;
		await database.query(
			`INSERT INTO trades (user_id, portfolio_id, symbol, side, status, entry_date, exit_date, net_pnl)
			 VALUES ($1, $2, $3, 'LONG', 'CLOSED', $4, $4, $5)`,
			[userId, id, symbol, CLOSED_AT, netPnl],
		);
	}
	await database.end();
}

const accountButton = (page: Page, name: string | RegExp) =>
	page.getByRole("button", { name });
const counted = (page: Page) =>
	page.getByRole("region", { name: "Counted accounts" });

async function chooseAll(page: Page) {
	await accountButton(page, /^Bangkok/).click();
	await page.getByRole("menuitem", { name: /^All USD accounts/ }).click();
	await expect(accountButton(page, /^All USD accounts/)).toBeVisible();
}

test("all accounts add up, and name what counts and what does not", async ({
	page,
}) => {
	await signUpWithAccounts(page, ACCOUNTS);
	await open(page, "/home?period=all");
	expect(await expectHomeResult(page, 1)).toBe(100);
	await chooseAll(page);

	await expect(counted(page)).toContainText("Counts Bangkok, New York.");
	await expect(counted(page)).toContainText(
		"Left out: Practice (demo), Euro (EUR).",
	);
	expect(await expectHomeResult(page, 2)).toBe(70);
	await expect(page.getByText(/daily limit/i)).toHaveCount(0);

	await page.reload();
	await expect(accountButton(page, /^All USD accounts/)).toBeVisible();

	await counted(page).getByText("Include demo accounts").click();
	expect(await expectHomeResult(page, 3)).toBe(1070);
	await counted(page).getByText("Leave out demo accounts").click();
	expect(await expectHomeResult(page, 2)).toBe(70);

	await open(page, "/trades?period=all");
	await expectListTotal(page, 2, "+$70.00");
	await expect(tradeRow(page, "BKK")).toContainText("Bangkok");
	await expect(tradeRow(page, "NYC")).toContainText("New York");
	await expect(tradeRow(page, "EURO")).toHaveCount(0);
});

test("a trade counts on the day of its own account", async ({ page }) => {
	await signUpWithAccounts(page, ACCOUNTS);
	await open(page, "/calendar?year=2026&month=3");
	await chooseAll(page);
	const day = (of: number) =>
		page.getByRole("button", { name: new RegExp(`March ${of}, 2026`) });
	await expect(day(10)).toHaveAccessibleName(/1 trade.*\+\$100\.00/);
	await expect(day(11)).toHaveAccessibleName(/1 trade.*-\$30\.00/);
	await day(11).click();
	const chosen = page.getByRole("region", { name: "Chosen day" });
	await expect(chosen).toContainText("New York");
	await expect(chosen).not.toContainText("Bangkok");

	await chosen.getByRole("link", { name: "Review" }).click();
	await page
		.getByRole("region", { name: "Choose an account" })
		.getByRole("button", { name: /^New York/ })
		.click();
	await expect(
		page
			.getByRole("region", { name: "Review", exact: true })
			.getByRole("listitem", { name: /^NYC/ }),
	).toBeVisible();
	await expect(page).toHaveURL(/day=2026-03-11/);
});

test("a page and a panel that need one account ask for it", async ({
	page,
}) => {
	await signUpWithAccounts(page, ACCOUNTS);
	await open(page, "/trades?period=all");
	await chooseAll(page);

	await page.getByRole("button", { name: "Log trade" }).first().click();
	const panel = page.getByRole("dialog", { name: "Log trade" });
	const choices = panel.getByRole("list", { name: "Accounts" });
	await expect(choices.getByRole("button")).toHaveCount(4);
	await expect(panel.getByLabel("Opened", { exact: true })).toHaveCount(0);
	await choices.getByRole("button", { name: /^New York/ }).click();
	await expect(panel.getByLabel("Account", { exact: true })).toContainText(
		"New York",
	);
	await page.keyboard.press("Escape");
	await expect(accountButton(page, /^All USD accounts/)).toBeVisible();

	await open(page, "/reviews");
	const question = page.getByRole("region", { name: "Choose an account" });
	await expect(question).toContainText("A review belongs to one account.");
	await question.getByRole("button", { name: /^New York/ }).click();
	await expect(accountButton(page, /^New York/)).toBeVisible();
	await expect(question).toHaveCount(0);
	await expect(
		page.getByRole("heading", { name: "Reviews", level: 1 }),
	).toBeFocused();
});

test("a delete from all accounts deletes in the account of the trade", async ({
	page,
}) => {
	await signUpWithAccounts(page, ACCOUNTS);
	await open(page, "/trades?period=all");
	await chooseAll(page);
	await tradeRow(page, "NYC").getByRole("link").first().click();
	await expect(tradePanel(page)).toContainText("New York");
	await tradePanel(page).getByRole("link", { name: "Open trade" }).click();
	await expect(page).toHaveURL(/\/trades\/\d+/);
	await expect(page.getByText(/New York, /)).toBeVisible();
	await page.getByRole("button", { name: "Delete trade" }).click();
	await page
		.getByRole("alertdialog")
		.getByRole("button", { name: /Delete/ })
		.click();
	await expectListTotal(page, 1, "+$100.00");
	await expect(accountButton(page, /^All USD accounts/)).toBeVisible();
});

test("a trader with one account sees no choice of all accounts", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/home");
	await accountButton(page, /^Sam Main/).click();
	await expect(page.getByRole("menuitem", { name: /^Sam Main/ })).toBeVisible();
	await expect(page.getByRole("menuitem", { name: /^All/ })).toHaveCount(0);
	await expect(
		page.getByRole("menuitemcheckbox", { name: /demo/ }),
	).toHaveCount(0);
});

test.describe("on a phone of 320 px", () => {
	test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

	test("the account and the result of a trade both fit", async ({ page }) => {
		await signUpWithAccounts(page, [
			{
				...ACCOUNTS[0],
				name: "Averylongaccountnamewithoutanyspacesthatabrokermade",
			},
			{
				...ACCOUNTS[1],
				name: "A challenge account with a very long name 2026",
			},
		]);
		await open(page, "/trades?period=all");
		await accountButton(page, /^Account: |^Averylong/).click();
		await page.getByRole("menuitem", { name: /^All accounts/ }).click();
		const row = tradeRow(page, "NYC");
		await expect(row.getByText("-$30.00")).toBeInViewport({ ratio: 1 });
		await expect(
			row
				.getByText("A challenge account with a very long name 2026")
				.filter({ visible: true }),
		).toBeInViewport({ ratio: 1 });
		for (const path of ["/home", "/trades", "/calendar", "/insights"]) {
			await open(page, `${path}?period=all`);
			await expect(counted(page)).toBeVisible();
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth - innerWidth,
				),
			).toBeLessThanOrEqual(0);
		}
	});
});
