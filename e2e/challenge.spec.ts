import type { Page } from "@playwright/test";
import { expect, open, SeedUser, signIn, test } from "./support";

const PATH = "/settings/accounts/challenge";
const answer = (page: Page) =>
	page.getByRole("region", { name: "On your trading days" });
const tryLimits = (page: Page) =>
	page.getByRole("button", { name: "Try these limits" });

async function fillLimits(page: Page) {
	await page.getByLabel("Starting balance").fill("10000");
	await page.getByLabel("Profit target").fill("800");
	await page.getByLabel("Daily loss limit").fill("700");
	await page.getByLabel("Overall loss limit").fill("1000");
	await page.getByLabel("Fewest trading days").fill("3");
}

// Alice's Main USD has 36 trading days, and no spec writes to it.
test("counts the starts of a journal, and opens one that failed", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/settings/accounts");
	await page
		.getByRole("link", { name: "Try limits on your past trades" })
		.click();
	await tryLimits(page).click();
	await expect(page.getByText("Enter the starting balance.")).toBeVisible();
	await fillLimits(page);
	await tryLimits(page).dblclick();

	await expect(answer(page)).toContainText(
		"11 of 36 starts reached the target.",
	);
	await expect(answer(page)).toContainText(
		"8 hit the daily limit. 3 hit the overall limit. 14 were not finished.",
	);
	await expect(answer(page)).toContainText("It does not move up");
	await expect(answer(page)).toContainText("they are not separate tests");
	await expect(answer(page)).toContainText(
		"JotTrade cannot promise the result of a firm.",
	);
	await expect(answer(page)).toBeFocused();
	await expect(answer(page)).not.toContainText(/%|chance|probab/i);

	await answer(page)
		.getByRole("button", { name: /^Hit the daily limit/ })
		.click();
	const start = answer(page).getByRole("button", { name: /ended/ }).first();
	await start.click();
	await expect(answer(page)).toContainText("The daily limit was $700.00.");
	await answer(page).getByRole("link").first().click();
	await expect(page).toHaveURL(/\/trades\/\d+/);
	await page.goBack();
	await expect(answer(page)).toContainText("The daily limit was $700.00.");
	await page.reload();
	await expect(answer(page)).toContainText("The daily limit was $700.00.");
	await expect(page.getByLabel("Profit target")).toHaveValue("800");
});

test("a limit that moves gives other counts, and Back gives the first ones", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, PATH);
	await fillLimits(page);
	await tryLimits(page).click();
	await expect(answer(page)).toContainText("3 hit the overall limit.");

	await page
		.getByLabel("The overall limit")
		.selectOption({ label: "Moves up at the end of each day" });
	await tryLimits(page).click();
	await expect(page.getByText("Choose where the limit stops.")).toBeVisible();
	await page
		.getByLabel("Where it stops moving")
		.selectOption({ label: "Never" });
	await tryLimits(page).click();
	await expect(answer(page)).toContainText(
		"It moves up at the end of each day. It has no balance where it stops.",
	);
	await expect(answer(page)).not.toContainText("3 hit the overall limit.");

	await page.goBack();
	await expect(answer(page)).toContainText("3 hit the overall limit.");
	await expect(page.getByLabel("The overall limit")).toHaveValue("FIXED");
});

test("an account with few days gives no counts", async ({ page }) => {
	await signIn(page, SeedUser.Alice);
	await open(page, PATH);
	await page
		.getByLabel("Use the trades of")
		.selectOption({ label: "EUR Swing, EUR" });
	await fillLimits(page);
	await tryLimits(page).click();
	await expect(answer(page)).toContainText("Few days");
	await expect(answer(page)).toContainText("This needs 20");
	await expect(answer(page)).not.toContainText("starts");
	await expect(answer(page)).toContainText("€1,000.00");
});
