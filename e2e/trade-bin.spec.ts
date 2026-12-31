import type { Page } from "@playwright/test";
import {
	expect,
	fillOpened,
	open,
	openTradePage,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

const SYMBOL = "E2EBIN";
const NAME = `${SYMBOL} long trade`;

async function logTrade(page: Page) {
	await open(page, "/trades?period=all");
	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill(SYMBOL);
	await fillOpened(form, "2026-09-01T08:00");
	await form.getByLabel("Entry", { exact: true }).fill("100");
	await form.getByLabel(/^Size,/).fill("2");
	await form.getByText("Closed", { exact: true }).click();
	await form.getByLabel("Exit", { exact: true }).fill("110");
	await form.getByRole("textbox", { name: "Closed" }).fill("2026-09-01T12:00");
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await expect(form).toBeHidden();
}

test("a deleted trade comes back with Undo from the keyboard, and from Settings", async ({
	page,
}) => {
	await signIn(page, SeedUser.Erin);
	await logTrade(page);
	const row = tradeRow(page, SYMBOL);
	await expect(row).toContainText("+$20.00");

	await openTradePage(page, row.locator("[data-trade-link]"));
	await page.getByRole("button", { name: "Delete trade" }).focus();
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/trades(\?|$)/);
	await expect(row).toHaveCount(0);
	const undo = page.getByRole("button", { name: "Undo" });
	await expect(undo).toBeFocused();
	await expect(
		page.locator("[aria-live=polite]").getByText(`${NAME} deleted`),
	).toBeVisible();
	await page.keyboard.press("Enter");
	await expect(page.getByText(`${NAME} restored`)).toBeVisible();
	await expect(row).toContainText("+$20.00");

	await openTradePage(page, row.locator("[data-trade-link]"));
	await page.getByRole("button", { name: "Delete trade" }).click();
	// The trade page has no rows, so only the address shows that the delete is saved.
	await expect(page).toHaveURL(/\/trades(\?|$)/);
	await expect(row).toHaveCount(0);
	await page.setViewportSize({ width: 320, height: 700 });
	await open(page, "/settings/data");
	const deleted = page
		.getByRole("region", { name: "Deleted trades" })
		.getByRole("listitem")
		.filter({ hasText: SYMBOL });
	await expect(deleted).toContainText(/Goes away in (29|30) days/);
	const overflow = await page.evaluate(
		() =>
			document.documentElement.scrollWidth -
			document.documentElement.clientWidth,
	);
	expect(overflow).toBe(0);
	await deleted.getByRole("button", { name: `Restore: ${NAME}` }).click();
	await expect(deleted).toHaveCount(0);
	await page.setViewportSize({ width: 1280, height: 800 });
	await open(page, "/trades?period=all");
	await expect(row).toContainText("+$20.00");

	await openTradePage(page, row.locator("[data-trade-link]"));
	await page.getByRole("button", { name: "Delete trade" }).click();
	await expect(page).toHaveURL(/\/trades(\?|$)/);
	await expect(row).toHaveCount(0);
	await open(page, "/settings/data");
	await deleted.getByRole("button", { name: `Delete now: ${NAME}` }).click();
	const dialog = page.getByRole("alertdialog", {
		name: `Delete the ${NAME} for good?`,
	});
	await dialog.getByRole("button", { name: "Delete for good" }).click();
	await expect(deleted).toHaveCount(0);
	await page.reload();
	await expect(
		page.getByRole("heading", { name: "Deleted trades" }),
	).toBeVisible();
	await expect(page.getByText("Loading deleted trades")).toHaveCount(0);
	await expect(deleted).toHaveCount(0);
});
