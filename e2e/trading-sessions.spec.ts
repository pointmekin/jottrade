import {
	expect,
	expectListTotal,
	open,
	SeedUser,
	signIn,
	test,
} from "./support";

// Sam's seed has the message that the sessions changed. No other spec presses "Got it" as Sam.
test("the app says one time that the sessions changed", async ({ page }) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/insights/performance?period=all");
	const message = page.getByRole("region", { name: "Your sessions changed" });
	await expect(message).toContainText("London 08:00 to 12:00 in London");
	await message.getByRole("button", { name: "Got it" }).click();
	await expect(message).toBeHidden();
	await page.reload();
	await expect(
		page.getByRole("heading", { name: "By session and weekday" }),
	).toBeVisible();
	await expect(message).toBeHidden();
});

// Bob's trades have no other spec that reads them by session.
test("an own session on a phone is in Insights, opens the same trades, and a removed one says so", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await signIn(page, SeedUser.Bob);
	await open(page, "/settings/sessions");
	const name = page.getByLabel("Name");
	await expect(name).toHaveCount(3);
	const startBox = await page.getByLabel("Starts").first().boundingBox();
	expect(startBox?.width, "the time is readable").toBeGreaterThan(120);

	await page.getByLabel("Ends").nth(1).fill("13:00");
	await page.getByRole("button", { name: "Save sessions" }).click();
	await expect(page.getByRole("alert")).toContainText(
		"London and New York overlap in some weeks",
	);
	await page.getByRole("button", { name: "Remove London" }).click();
	await page.getByRole("button", { name: "Remove New York" }).click();
	await page.getByRole("button", { name: "Add session" }).click();
	await name.nth(1).fill("Night desk");
	await page.getByLabel("Starts").nth(1).fill("16:00");
	await page.getByLabel("Ends").nth(1).fill("08:59");
	await page.getByLabel("Clock of").nth(1).selectOption({ label: "Tokyo" });
	await page.getByRole("button", { name: "Save sessions" }).dblclick();
	await expect(page.getByText("Sessions saved")).toBeVisible();
	await page.reload();
	await expect(name).toHaveCount(2);
	await expect(name.nth(1)).toHaveValue("Night desk");

	await open(page, "/insights/performance?period=all");
	await page
		.getByRole("radiogroup", { name: "Group the result by" })
		.getByText("Session", { exact: true })
		.click();
	await expect(
		page.getByText("Night desk 16:00 to 08:59 in Tokyo"),
	).toBeVisible();
	const row = page.getByRole("link", {
		name: /^Open \d+ trades?: Night desk$/,
	});
	const label = (await row.getAttribute("aria-label")) ?? "";
	await row.click();
	await expect(page.getByText("Session: Night desk")).toBeVisible();
	await expectListTotal(page, Number(/\d+/.exec(label)?.[0]));

	await open(page, "/trades?period=all&session=LONDON");
	await expect(page.getByText("Session: no longer in your list")).toBeVisible();
	await page.getByRole("button", { name: "Clear session filter" }).click();
	await expect(page.locator("[data-trade-link]").first()).toBeVisible();
});
