import { expect, fillOpened, open, SeedUser, signIn, test } from "./support";

const SYMBOL = "E2ECRUD";
const STRATEGY = "E2E Breakout";
const CRITERION = "Price closes above the range high.";

test("create with a strategy, edit and delete a trade, with each change kept after a reload", async ({
	page,
}) => {
	await signIn(page, SeedUser.Erin);
	await open(page, "/strategies");
	await page.getByRole("button", { name: "New Strategy" }).click();
	await page.getByPlaceholder("e.g. Breakout").fill(STRATEGY);
	await page
		.getByRole("group", { name: "Entry criteria" })
		.getByRole("button", { name: "Add criterion" })
		.click();
	await page
		.getByRole("textbox", { name: "Entry criterion 1" })
		.fill(CRITERION);
	await page.getByRole("button", { name: "Create Strategy" }).click();
	await expect(page.getByText("Saved.")).toBeVisible();

	await open(page, "/journal");
	const row = page.getByRole("link", { name: new RegExp(SYMBOL) });

	await page.getByRole("button", { name: "Log Trade" }).click();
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

	await row.click();
	await expect(page.getByRole("heading", { name: SYMBOL })).toBeVisible();
	await expect(
		page.getByRole("group", { name: "Strategy" }).getByRole("combobox"),
	).toHaveText(STRATEGY);
	const exitPrice = page
		.getByRole("group", { name: "Exit Price" })
		.getByRole("textbox");
	await exitPrice.fill("115");
	await page.getByRole("button", { name: "Save Changes" }).click();
	await expect(
		page.getByRole("region", { name: "Trade returns" }),
	).toContainText("Net P&L+$30.00");

	await page.reload();
	await expect(exitPrice).toHaveValue("115");
	await expect(
		page.getByRole("region", { name: "Trade returns" }),
	).toContainText("Net P&L+$30.00");

	await page.getByRole("button", { name: "Delete trade" }).click();
	const confirm = page.getByRole("alertdialog", { name: "Delete trade?" });
	await confirm.getByRole("button", { name: "Delete permanently" }).click();
	await expect(page).toHaveURL(/\/journal(\?|$)/);
	await page.reload();
	await expect(page.getByRole("heading", { name: "Journal" })).toBeVisible();
	await expect(row).toHaveCount(0);
});

const DRAFT_SYMBOL = "E2EDRAFT";

test.describe("log trade draft on a phone", () => {
	test.use({ viewport: { width: 375, height: 812 } });

	test("a draft survives a reload, and a lost response and a retry make one trade", async ({
		page,
	}) => {
		await signIn(page, SeedUser.Erin);
		await open(page, "/journal");
		await page.getByRole("button", { name: "Log Trade" }).click();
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
		await page.getByRole("button", { name: "Log Trade Draft" }).click();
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
		await expect(page.getByRole("button", { name: "Log Trade" })).toHaveText(
			"Log Trade",
		);

		await rows.click();
		await page.getByRole("button", { name: "Delete trade" }).click();
		await page
			.getByRole("alertdialog", { name: "Delete trade?" })
			.getByRole("button", { name: "Delete permanently" })
			.click();
		await expect(page).toHaveURL(/\/journal(\?|$)/);
	});
});

test("each account shows only its own draft", async ({ page }) => {
	await signIn(page, SeedUser.Bob);
	await open(page, "/journal");
	const logTrade = page.getByRole("button", { name: /^Log Trade/ });
	const form = page.getByRole("dialog", { name: "Log trade" });
	const symbol = form.getByRole("textbox", { name: "Symbol" });
	await logTrade.click();
	await symbol.fill(DRAFT_SYMBOL);
	await form.getByRole("button", { name: "Keep as draft" }).click();
	await expect(logTrade).toHaveAccessibleName("Log Trade Draft");

	await page.getByRole("button", { name: /Bob Main/ }).click();
	await page.getByRole("menuitem", { name: /Bob Crypto/ }).click();
	await expect(logTrade).toHaveAccessibleName("Log Trade");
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
