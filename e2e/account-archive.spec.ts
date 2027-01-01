import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { Client } from "pg";
import {
	expect,
	expectHomeResult,
	open,
	SEED_PASSWORD,
	test,
	tradeRow,
} from "./support";

/** A new user with a default account "Old broker", which has an open trade, and "New broker". */
async function signUp(page: Page) {
	const email = `archive-${randomUUID()}@jottrade.test`;
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: { name: "Archive Fixture", email, password: SEED_PASSWORD },
	});
	expect(response.ok()).toBe(true);
	const database = new Client({
		connectionString: process.env.VERIFY_DATABASE_URL,
	});
	await database.connect();
	const {
		rows: [{ id: userId }],
	} = await database.query(`SELECT id FROM "user" WHERE email = $1`, [email]);
	await database.query("DELETE FROM portfolios WHERE user_id = $1", [userId]);
	for (const [name, symbol, pnl] of [
		["Old broker", "OLD", 100],
		["New broker", "NEW", 40],
	]) {
		const {
			rows: [{ id }],
		} = await database.query(
			`INSERT INTO portfolios (user_id, name, currency, is_default) VALUES ($1, $2, 'USD', $3) RETURNING id`,
			[userId, name, name === "Old broker"],
		);
		await database.query(
			`INSERT INTO trades (user_id, portfolio_id, symbol, side, status, entry_date, exit_date, net_pnl)
			 VALUES ($1, $2, $3, 'LONG', 'CLOSED', now() - interval '3 days', now() - interval '2 days', $4)`,
			[userId, id, symbol, pnl],
		);
		if (name === "Old broker")
			await database.query(
				`INSERT INTO trades (user_id, portfolio_id, symbol, side, status, entry_date, entry_price, quantity)
				 VALUES ($1, $2, 'XAUUSD', 'LONG', 'OPEN', now() - interval '1 day', 2400, 1)`,
				[userId, id],
			);
	}
	await database.end();
}

const accountRow = (page: Page, name: string) =>
	page
		.getByRole("listitem")
		.filter({ has: page.getByRole("heading", { name }) });
const switcher = (page: Page, name: string | RegExp) =>
	page.getByRole("button", { name });
const notice = (page: Page) =>
	page.getByRole("region", { name: "Archived account", exact: true });

async function chooseArchive(page: Page, name: string) {
	await page.getByRole("button", { name: `More actions for ${name}` }).click();
	await page.getByRole("menuitem", { name: "Archive" }).click();
}

test("an archived account leaves the daily pages, stays readable, and comes back", async ({
	page,
	context,
}) => {
	test.slow();
	await signUp(page);
	const secondTab = await context.newPage();
	await open(secondTab, "/trades?period=all");
	await expect(switcher(secondTab, /^Old broker/)).toBeVisible();
	await secondTab.getByRole("button", { name: "Log trade" }).click();
	const form = secondTab.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill("AAPL");
	await form.getByLabel("Entry", { exact: true }).fill("100");
	await form.getByLabel(/^Size,/).fill("1");

	// The chosen account, not only the default one: the archive must leave it.
	await open(page, "/trades?period=all");
	await switcher(page, /^Old broker/).click();
	await page.getByRole("menuitem", { name: /^Old broker/ }).click();
	await page.getByRole("button", { name: "Views", exact: true }).click();
	await page.getByRole("menuitem", { name: "Save current as…" }).click();
	await page.getByLabel("Name").fill("Old trades");
	await page.getByLabel("Always open in Old broker").check();
	await page.getByRole("button", { name: "Save view" }).click();
	await expect(page.getByText("View: Old trades")).toBeVisible();

	await open(page, "/settings/accounts");
	await chooseArchive(page, "Old broker");
	const ask = page.getByRole("alertdialog", { name: "Archive Old broker?" });
	await expect(ask).toContainText("1 trade is still open: XAUUSD Long.");
	await expect(ask).toContainText("New broker becomes your default account.");
	await ask.getByRole("button", { name: "Archive" }).dblclick();
	await expect(ask).toBeHidden();

	const archived = page.getByRole("region", { name: "Archived accounts" });
	await expect(archived).toContainText("Old broker");
	await page.reload();
	await expect(switcher(page, /^New broker/)).toBeVisible();
	await switcher(page, /^New broker/).click();
	await expect(page.getByRole("menuitem", { name: /^Old/ })).toHaveCount(0);
	await page.keyboard.press("Escape");

	// The server refuses a trade of the tab that still had the account open.
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await expect(form).toContainText(
		"This account is archived, so it takes nothing new.",
	);
	await expect(form.getByRole("textbox", { name: "Symbol" })).toHaveValue(
		"AAPL",
	);
	await secondTab.reload();
	await expect(switcher(secondTab, /^New broker/)).toBeVisible();
	await secondTab.close();

	// The last account in use stays.
	await chooseArchive(page, "New broker");
	const last = page.getByRole("alertdialog", {
		name: "New broker is the only account that you use",
	});
	await last.getByRole("button", { name: "Close" }).click();

	await open(page, "/trades");
	await page.getByRole("button", { name: "Views", exact: true }).click();
	const view = page.getByRole("menuitem", { name: /^Old trades/ });
	await expect(view).toContainText("Opens Old broker, which is archived");
	await view.click();
	await expect(notice(page)).toBeVisible();

	await open(page, "/settings/accounts");
	await page.getByRole("button", { name: "Open Old broker" }).click();
	await expect(notice(page)).toContainText("It takes no new trades.");
	await expect(tradeRow(page, "OLD")).toBeVisible();
	await expect(tradeRow(page, "XAUUSD")).toBeVisible();

	// New records ask for an account, and do not offer this one.
	await page.getByRole("button", { name: "Log trade" }).click();
	const log = page.getByRole("dialog", { name: "Log trade" });
	await expect(log).toContainText("Which account is this trade in?");
	await expect(log.getByRole("button", { name: /^New broker/ })).toBeVisible();
	await expect(log.getByRole("button", { name: /^Old broker/ })).toHaveCount(0);
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: "Import", exact: true }).click();
	const load = page.getByRole("dialog", { name: "Import from Exness" });
	await expect(load.getByRole("button", { name: /^New/ })).toBeVisible();
	await expect(load.getByRole("button", { name: /^Old/ })).toHaveCount(0);
	await page.keyboard.press("Escape");

	await page.goBack();
	await expect(archived).toContainText("Old broker");
	await page.getByRole("button", { name: "Use again Old broker" }).click();
	await expect(archived).toHaveCount(0);
	await expect(notice(page)).toBeHidden();
	await open(page, "/home?period=all");
	await page.getByRole("button", { name: /^(Old|New) broker/ }).click();
	await page.getByRole("menuitem", { name: /^All accounts/ }).click();
	expect(await expectHomeResult(page, 2)).toBe(140);
});

test("the delete dialog offers the archive first", async ({ page }) => {
	await signUp(page);
	await open(page, "/settings/accounts");
	await page
		.getByRole("button", { name: "More actions for New broker" })
		.click();
	await page.getByRole("menuitem", { name: "Delete" }).click();
	await page.getByRole("button", { name: "Archive instead" }).click();
	const ask = page.getByRole("alertdialog", { name: "Archive New broker?" });
	await ask.getByRole("button", { name: "Archive" }).click();
	await expect(ask).toBeHidden();
	await expect(
		accountRow(page, "New broker").getByRole("button", {
			name: "Open New broker",
		}),
	).toBeVisible();
});
