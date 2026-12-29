import type { Page } from "@playwright/test";
import {
	expect,
	open,
	openTradePage,
	SeedUser,
	signIn,
	test,
	tradeLinks,
} from "./support";

const panel = (page: Page) => page.getByRole("dialog", { name: "Find or ask" });
const field = (page: Page) =>
	panel(page).getByRole("combobox", { name: "Find or ask" });

/** Not the code that the panel shares with the navigation (`command-palette-store-*.js`). */
const PALETTE_CODE = /\/assets\/command-palette-(?!store-)[^/]+\.js$/;

async function openPanel(page: Page, path: string) {
	// An early shortcut counts, so a second one while the code loads would close the panel.
	const code = page.waitForResponse(PALETTE_CODE);
	await open(page, path);
	await code;
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	await expect(async () => {
		await page.keyboard.press("ControlOrMeta+k");
		await expect(field(page)).toBeVisible({ timeout: 1000 });
	}).toPass();
}

test("finds a trade by symbol and by a Thai note, open ones first", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await openPanel(page, "/home");

	await field(page).fill("nvda");
	const first = panel(page).getByRole("option").first();
	await expect(first).toContainText("Open");
	await expect(first).toContainText("NVDA");
	await expect(first).toHaveAttribute("aria-selected", "true");
	await expect(panel(page).getByRole("option").nth(1)).not.toContainText(
		"Open",
	);

	await field(page).fill("บันทึก");
	await expect(first).toContainText("VERYLONGSYMBOLNAME.EXCHANGE");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/trades\/\d+$/);
	await expect(
		page.getByRole("heading", { name: "VERYLONGSYMBOLNAME.EXCHANGE" }),
	).toBeVisible();
	await expect(panel(page)).toBeHidden();
});

test("Enter pressed before the results still opens the first one", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	// Slow answers, so Enter comes before the accounts too.
	await page.route("**/_serverFn/**", async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 1000));
		await route.continue();
	});
	await openPanel(page, "/calendar");
	await field(page).fill("leap day");
	await page.keyboard.press("Enter");
	await expect(page.getByRole("heading", { name: "TSLA" })).toBeVisible();
});

test("a trade found from a trade in a list has no arrows, and Back opens Trades", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/trades?period=all&symbol=SPY&symbolMatch=exact");
	await openTradePage(page, tradeLinks(page).first());
	const arrows = page.getByRole("navigation", { name: "Trades in this list" });
	await expect(arrows).toContainText("1 of");

	await page.keyboard.press("ControlOrMeta+k");
	await field(page).fill("leap day");
	await expect(panel(page).getByRole("option").first()).toContainText("TSLA");
	await page.keyboard.press("Enter");
	await expect(page.getByRole("heading", { name: "TSLA" })).toBeVisible();
	await expect(page).toHaveURL(/\/trades\/\d+$/);
	await expect(arrows).toHaveCount(0);
	await page.getByRole("link", { name: "Back to Trades" }).click();
	await expect(
		page.getByRole("heading", { name: "Trades", exact: true }),
	).toBeVisible();
	expect(page.url()).not.toContain("SPY");
});

test("the full set has the same count as the Trades list, without the filters before it", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await openPanel(page, "/trades?side=SHORT&period=ytd");
	await field(page).fill("tsla");
	const all = panel(page).getByText(/^All \d+ TSLA trades$/);
	const count = /\d+/.exec((await all.textContent()) ?? "")?.[0];
	await all.click();
	await expect(page).toHaveURL(/period=all/);
	await expect(page).not.toHaveURL(/side=/);
	await expect(
		page.getByText(new RegExp(`^${count} trades, .* closed`)),
	).toBeVisible();
});

test("a trade of another user or another account is not found", async ({
	page,
}) => {
	await signIn(page, SeedUser.Bob);
	await openPanel(page, "/home");
	for (const text of ["nvda", "leap day", "btcusd"]) {
		await field(page).fill(text);
		await expect(
			panel(page).getByText(`No trade in Bob Main matches “${text}”.`),
		).toBeVisible();
	}
	await field(page).fill("qqq");
	await expect(panel(page).getByText("The only QQQ trade")).toBeVisible();
});

test("opens one page of Settings by its name", async ({ page }) => {
	await signIn(page, SeedUser.Alice);
	await openPanel(page, "/home");
	await field(page).fill("trading rules");
	await expect(panel(page).getByRole("option").first()).toHaveText(
		"Go to Settings: Trading rules",
	);
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/settings\/rules$/);
	await expect(
		page.getByRole("heading", { name: "Trading rules" }).first(),
	).toBeVisible();
});

test("a lost response and a retry make one trade", async ({ page }) => {
	const symbol = "FINDRETRY";
	await signIn(page, SeedUser.Erin);
	await openPanel(page, "/trades?period=all");
	await field(page).fill(`long ${symbol} 50 3 units`);
	await panel(page)
		.getByRole("option", { name: new RegExp(`Log long ${symbol}`) })
		.click();
	const confirm = panel(page).getByRole("button", { name: "Confirm and save" });
	await expect(panel(page).getByLabel("Entry price")).toHaveValue("50");

	// The server saves the trade, but the browser does not get the response.
	let isLost = false;
	await page.route("**/_serverFn/**", async (route) => {
		if (isLost || route.request().method() !== "POST") return route.continue();
		isLost = true;
		await route.fetch();
		return route.abort();
	});
	await confirm.click();
	await expect(panel(page).getByText(/^Could not save/)).toBeVisible();
	await expect(panel(page).getByLabel("Entry price")).toHaveValue("50");
	await confirm.click();
	await expect(panel(page)).toBeHidden();
	await expect(page.getByText("Trade logged")).toBeVisible();

	await page.reload();
	const rows = page.getByRole("link", { name: new RegExp(symbol) });
	await expect(rows).toHaveCount(1);
	await openTradePage(page, rows);
	await page.getByRole("button", { name: "Delete trade" }).click();
	await page
		.getByRole("alertdialog", { name: "Delete trade?" })
		.getByRole("button", { name: "Delete permanently" })
		.click();
	await expect(page).toHaveURL(/\/trades(\?|$)/);
});

for (const width of [320, 375]) {
	test(`the results fit a phone of ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 700 });
		await signIn(page, SeedUser.Alice);
		await open(page, "/home");
		await page.getByRole("button", { name: "Find or ask" }).click();
		await field(page).fill("verylong");
		await expect(panel(page).getByRole("option").first()).toBeInViewport({
			ratio: 1,
		});
		for (const target of [page.locator("html"), panel(page)]) {
			expect(
				await target.evaluate((node) => node.scrollWidth - node.clientWidth),
			).toBe(0);
		}
	});
}

test("one shortcut before the code is here opens the panel when it is ready", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	let send = () => {};
	const isSent = new Promise<void>((resolve) => {
		send = resolve;
	});
	await page.route(PALETTE_CODE, async (route) => {
		await isSent;
		await route.continue();
	});
	await open(page, "/home");
	await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
	await page.keyboard.press("ControlOrMeta+k");
	await expect(field(page)).toBeHidden();
	send();
	await expect(field(page)).toBeVisible();
});

test("a panel that does not load leaves the page as it is", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await page.route(PALETTE_CODE, (route) => route.abort());
	await open(page, "/home");
	const heading = page.getByRole("heading", { level: 1 });
	await expect(heading).toBeVisible();
	await page.getByRole("button", { name: "Find or ask" }).click();
	await expect(page.getByText(/Find or ask did not load/)).toBeVisible();
	await expect(heading).toBeVisible();
});
