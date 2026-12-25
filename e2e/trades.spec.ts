import {
	expect,
	fillOpened,
	open,
	openTradePage,
	SeedUser,
	signIn,
	test,
	tradeLinks,
	tradeRow,
} from "./support";

const SYMBOL = "E2ECRUD";
const STRATEGY = "E2E Breakout";
const CRITERION = "Price closes above the range high.";

test("create with a strategy, edit and delete a trade, with each change kept after a reload", async ({
	page,
}) => {
	await signIn(page, SeedUser.Erin);
	await open(page, "/insights/strategies");
	await page.getByRole("button", { name: /^(New|Create a) strategy$/ }).click();
	await page.getByPlaceholder("e.g. Breakout").fill(STRATEGY);
	await page
		.getByRole("group", { name: "Entry criteria" })
		.getByRole("button", { name: "Add criterion" })
		.click();
	await page
		.getByRole("textbox", { name: "Entry criterion 1" })
		.fill(CRITERION);
	await page.getByRole("button", { name: "Create Strategy" }).click();
	await expect(page.getByText(`${STRATEGY} is saved.`)).toBeVisible();

	await open(page, "/trades?period=all");
	const row = tradeRow(page, SYMBOL);

	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill(SYMBOL);
	await fillOpened(form, "2026-09-01T08:00");
	await form.getByLabel("Entry", { exact: true }).fill("100");
	await form.getByLabel(/^Size,/).fill("2");
	await form
		.getByRole("combobox", { name: "Strategy" })
		.selectOption({ label: STRATEGY });
	await form.getByRole("button", { name: "Show playbook" }).click();
	await expect(form.getByText(CRITERION)).toBeVisible();
	await form.getByText("Closed", { exact: true }).click();
	await form.getByLabel("Exit", { exact: true }).fill("110");
	await form.getByRole("textbox", { name: "Closed" }).fill("2026-09-01T12:00");
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();

	await expect(form).toBeHidden();
	await page.reload();
	await expect(row).toContainText("+$20.00");

	await open(page, `/trades?period=all&symbol=${SYMBOL}`);
	await openTradePage(page, row);
	await expect(page.getByRole("heading", { name: SYMBOL })).toBeVisible();
	await expect(
		page.getByRole("combobox", { name: "Strategy of this trade" }),
	).toHaveText(STRATEGY);
	await page.getByRole("button", { name: "Edit facts" }).click();
	await expect(
		page.getByRole("combobox", { name: "Strategy", exact: true }),
	).toHaveText(STRATEGY);
	const exitPrice = page.getByRole("textbox", { name: "Exit price" });
	await exitPrice.fill("115");
	await page.getByRole("button", { name: "Save Changes" }).click();
	const result = page.getByRole("region", { name: "Result" });
	await expect(result).toContainText("+$30.00");

	await page.reload();
	await expect(page.getByRole("region", { name: "The trade" })).toContainText(
		"Exit115",
	);
	await expect(result).toContainText("+$30.00");

	await page.getByRole("button", { name: "Delete trade" }).click();
	const confirm = page.getByRole("alertdialog", { name: "Delete trade?" });
	await confirm.getByRole("button", { name: "Delete permanently" }).click();
	await expect(page).toHaveURL(/\/trades\?/);
	await expect(page).toHaveURL(/period=all/);
	await expect(page).toHaveURL(new RegExp(`symbol=${SYMBOL}`));
	await page.reload();
	await expect(
		page.getByRole("heading", { name: "Trades", exact: true }),
	).toBeVisible();
	await expect(row).toHaveCount(0);
});

const DRAFT_SYMBOL = "E2EDRAFT";

test.describe("log trade draft on a phone", () => {
	test.use({ viewport: { width: 375, height: 812 } });

	test("a draft survives a reload, and a lost response and a retry make one trade", async ({
		page,
	}) => {
		await signIn(page, SeedUser.Erin);
		await open(page, "/trades?period=all");
		await page.getByRole("button", { name: "Log trade" }).click();
		const form = page.getByRole("dialog", { name: "Log trade" });
		await form.getByRole("textbox", { name: "Symbol" }).fill(DRAFT_SYMBOL);
		await fillOpened(form, "2026-09-02T08:00");
		await form.getByLabel("Entry", { exact: true }).fill("50");
		await form.getByLabel(/^Size,/).fill("3");
		await form.getByText(/and note$/).click();
		await form.getByRole("textbox", { name: "Note" }).fill("Draft note.");
		await expect(form.getByText(/Draft on this device/)).toBeVisible();
		// The first save already shows the notice, so wait for the save that has the note.
		await page.waitForFunction(() =>
			Object.values(localStorage).some((text) => text.includes("Draft note.")),
		);

		await page.reload();
		await page.getByRole("button", { name: "Log trade Draft" }).click();
		await expect(form.getByText(/Not in your journal yet/)).toBeVisible();
		await expect(form.getByRole("textbox", { name: "Symbol" })).toHaveValue(
			DRAFT_SYMBOL,
		);
		await expect(form.getByRole("textbox", { name: "Note" })).toHaveValue(
			"Draft note.",
		);

		// The server saves the trade, but the browser does not get the response.
		let isLost = false;
		await page.route("**/_serverFn/**", async (route) => {
			if (isLost || route.request().method() !== "POST")
				return route.continue();
			isLost = true;
			await route.fetch();
			return route.abort();
		});
		await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
		await expect(form.getByRole("alert")).toContainText(
			"Not saved. Your draft stays on this device.",
		);
		await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
		await expect(form).toBeHidden();
		await expect(page.getByText("Trade saved to journal")).toBeVisible();

		await page.reload();
		const rows = page.getByRole("link", { name: new RegExp(DRAFT_SYMBOL) });
		await expect(rows).toHaveCount(1);
		await expect(page.getByRole("button", { name: "Log trade" })).toHaveText(
			"Log trade",
		);

		await rows.click();
		await page.getByRole("button", { name: "Delete trade" }).click();
		await page
			.getByRole("alertdialog", { name: "Delete trade?" })
			.getByRole("button", { name: "Delete permanently" })
			.click();
		await expect(page).toHaveURL(/\/trades(\?|$)/);
	});
});

test("each account shows only its own draft", async ({ page }) => {
	await signIn(page, SeedUser.Bob);
	await open(page, "/trades");
	const logTrade = page.getByRole("button", { name: /^Log trade/ });
	const form = page.getByRole("dialog", { name: "Log trade" });
	const symbol = form.getByRole("textbox", { name: "Symbol" });
	await logTrade.click();
	await symbol.fill(DRAFT_SYMBOL);
	await form.getByRole("button", { name: "Keep as draft" }).click();
	await expect(logTrade).toHaveAccessibleName("Log trade Draft");

	await page.getByRole("button", { name: /Bob Main/ }).click();
	await page.getByRole("menuitem", { name: /Bob Crypto/ }).click();
	await expect(logTrade).toHaveAccessibleName("Log trade");
	await logTrade.click();
	await expect(symbol).toHaveValue("");
	await expect(form.getByText(/Draft on this device/)).toHaveCount(0);
	await form.getByRole("button", { name: "Cancel" }).click();

	await page.getByRole("button", { name: /Bob Crypto/ }).click();
	await page.getByRole("menuitem", { name: /Bob Main/ }).click();
	await logTrade.click();
	await expect(symbol).toHaveValue(DRAFT_SYMBOL);
	await expect(form.getByText(/Draft on this device/)).toBeVisible();
});

// Sam's data has no writer: 55 closed trades, 50 on a page.
test("the arrows of a trade walk the filtered, sorted list, and Back returns to its page", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all&sort=symbol&dir=asc&page=1");
	const rows = tradeLinks(page);
	await expect(rows).toHaveCount(50);
	await openTradePage(page, rows.last());
	const heading = page.getByRole("heading", { level: 1 });
	const arrows = page.getByRole("navigation", { name: "Trades in this list" });
	await expect(arrows).toContainText("50 of 55");
	const fiftieth = page.url();

	const next = arrows.getByRole("button", { name: "Next trade" });
	await next.click();
	await expect(arrows).toContainText("51 of 55");
	await expect(page).toHaveURL(/sort=symbol&dir=asc/);
	// The focus stays, so Enter goes on through the list.
	for (const place of [52, 53, 54, 55]) {
		await page.keyboard.press("Enter");
		await expect(arrows).toContainText(`${place} of 55`);
	}
	await expect(next).toHaveAttribute("aria-disabled", "true");
	await page.reload();
	await expect(arrows).toContainText("55 of 55");
	await expect(heading).toBeVisible();

	await page.getByRole("link", { name: "Back to Trades" }).click();
	await expect(page).toHaveURL(/page=2/);
	await expect(page).toHaveURL(/sort=symbol/);
	await expect(rows).toHaveCount(5);
	await openTradePage(page, rows.first());
	await arrows.getByRole("button", { name: "Previous trade" }).click();
	await expect(arrows).toContainText("50 of 55");
	expect(new URL(page.url()).pathname).toBe(new URL(fiftieth).pathname);
});

test("the arrows ask before they drop unsaved facts", async ({ page }) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all&sort=symbol&dir=asc&page=1");
	await openTradePage(page, tradeLinks(page).first());
	const arrows = page.getByRole("navigation", { name: "Trades in this list" });
	const next = arrows.getByRole("button", { name: "Next trade" });
	await expect(arrows).toContainText("1 of 55");
	await page.getByRole("button", { name: "Edit facts" }).click();
	const fees = page.getByRole("textbox", { name: "Fees" });
	await fees.fill("12.34");

	const question = page.getByRole("alertdialog", {
		name: "Leave without saving?",
	});
	await next.click();
	await question.getByRole("button", { name: "Keep editing" }).click();
	await expect(fees).toHaveValue("12.34");
	await expect(arrows).toContainText("1 of 55");

	await next.click();
	await question.getByRole("button", { name: "Leave without saving" }).click();
	await expect(arrows).toContainText("2 of 55");
});

test("All time stays All time after an old trade, and the trade page adds no period of its own", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all&symbol=NFLX");
	const row = tradeRow(page, "NFLX");
	await openTradePage(page, row);
	await expect(page).toHaveURL(/\/trades\/\d+\?.*period=all/);
	const trade = new URL(page.url()).pathname;
	const back = page.getByRole("link", { name: "Back to Trades" });
	await back.click();
	await expect(page).toHaveURL(/\/trades\?.*period=all/);
	await expect(page).toHaveURL(/symbol=NFLX/);
	await expect(row).toBeVisible();

	const dates = "dateFrom=2025-05-01&dateTo=2025-07-31";
	await open(page, `${trade}?period=custom&${dates}`);
	await expect(back).toHaveAttribute("href", /period=custom/);
	await expect(back).toHaveAttribute("href", new RegExp(dates));

	await open(page, `${trade}?symbol=NFLX`);
	// Without a period the list has the last 90 days, so this old trade is not in it.
	await expect(page.getByRole("region", { name: "Result" })).toBeVisible();
	await expect(
		page.getByRole("navigation", { name: "Trades in this list" }),
	).toHaveCount(0);
	expect(page.url()).not.toContain("period");
	await expect(back).toHaveAttribute("href", /symbol=NFLX/);
});

test("the arrows keep a filter, and a direct link has no arrows", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all&symbol=NFLX");
	await openTradePage(page, tradeLinks(page).first());
	await expect(page.getByRole("heading", { name: "NFLX" })).toBeVisible();
	const arrows = page.getByRole("navigation", { name: "Trades in this list" });
	await expect(arrows).toContainText("1 of 1");

	await open(page, new URL(page.url()).pathname);
	await expect(page.getByRole("region", { name: "Result" })).toContainText(
		"+$500.00",
	);
	await expect(arrows).toHaveCount(0);
	await page.getByRole("link", { name: "Back to Trades" }).click();
	await expect(
		page.getByRole("heading", { name: "Trades", exact: true }),
	).toBeVisible();
});

test("similar trades open their own list, and the way back shows no arrows of that list", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/trades?period=all&symbol=QQQ&weekday=1");
	await openTradePage(page, tradeLinks(page).first());
	await expect(page.getByRole("heading", { name: "QQQ" })).toBeVisible();
	const trade = new URL(page.url()).pathname;
	const similar = page.getByRole("region", { name: "Similar trades" });
	// They load when the section is almost in view.
	await similar.scrollIntoViewIfNeeded();
	await similar.getByRole("link", { name: "See them in Trades" }).click();
	await expect(page).toHaveURL(/\/trades\?.*symbolMatch=exact/);
	expect(page.url()).not.toContain("weekday");

	await open(page, trade);
	await similar.scrollIntoViewIfNeeded();
	await similar.getByRole("listitem").getByRole("link").first().click();
	const arrows = page.getByRole("navigation", { name: "Trades in this list" });
	await expect(arrows).toContainText("of 54");
	await page.goBack();
	await expect(page).toHaveURL(new RegExp(`${trade}$`));
	await expect(arrows).toHaveCount(0);
});

test.describe("a trade on a phone", () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test("shows the note after the result and the price line, before the facts", async ({
		page,
	}) => {
		await signIn(page, SeedUser.Sam);
		await open(page, "/trades?period=all&symbol=NFLX");
		await page.getByRole("link", { name: /NFLX/ }).click();
		await expect(
			page.getByRole("navigation", { name: "Trades in this list" }),
		).toContainText("1 of 1");
		const tops = await Promise.all(
			[
				page.getByRole("region", { name: "Result" }),
				page.getByRole("img", { name: /^Exit|^Entry/ }),
				page.getByRole("textbox", { name: "Your note" }),
				page.getByRole("region", { name: "Strategy and rules" }),
				page.getByLabel("Trade facts"),
				page.getByRole("region", { name: "Fills" }),
			].map(async (part) => {
				await expect(part).toBeVisible();
				return (await part.boundingBox())?.y ?? 0;
			}),
		);
		expect(tops).toEqual([...tops].sort((a, b) => a - b));
	});
});
