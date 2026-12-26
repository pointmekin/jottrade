import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, open, openImport, SEED_PASSWORD, test } from "./support";

const CSV = new URL("fixtures/catch-up.csv", import.meta.url).pathname;
const NOTE = "Waited for the retest, then took it.";
const PHONE = { width: 390, height: 844 };

/** A new user with three imported trades: EURUSD on Sep 1, then USDJPY and GBPUSD on Sep 2. */
async function signUpWithTrades(page: Page) {
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Catch up",
			email: `catch-up-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(response.ok()).toBe(true);
	await open(page, "/trades");
	await openImport(page);
	const dialog = page.getByRole("dialog", { name: "Import journal data" });
	const apply = dialog.getByRole("button", { name: "Apply import" });
	// The form starts again when the new account arrives, and forgets the tick.
	await expect(async () => {
		await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
		await dialog.locator('input[type="file"]').setInputFiles(CSV);
		await expect(apply).toBeVisible({ timeout: 3000 });
	}).toPass();
	await apply.click();
	await expect(dialog).toBeHidden();
}

/** The card in front. The one behind it is inert. */
const card = (page: Page) => page.locator("article:not([inert])");
const front = (page: Page, symbol: string) =>
	expect(card(page)).toHaveAccessibleName(new RegExp(`^${symbol} `));
const reviewed = (page: Page) =>
	page.getByRole("button", { name: "Reviewed", exact: true });

test("catch up on a phone: swipe, note, Undo, and on to the review of the day", async ({
	page,
}) => {
	test.slow();
	await page.setViewportSize(PHONE);
	await signUpWithTrades(page);

	await open(page, "/home");
	await page.getByRole("link", { name: "3 trades to catch up on" }).click();
	await expect(page).toHaveURL(/\/reviews\/catch-up$/);
	await front(page, "USDJPY");
	await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
	await expect(page.getByText("3 left")).toBeVisible();

	// A short drag goes back. A long one is an answer.
	const drag = async (distance: number) => {
		await page.mouse.move(150, 200);
		await page.mouse.down();
		await page.mouse.move(150 + distance, 204, { steps: 12 });
		await page.mouse.up();
	};
	await drag(45);
	await front(page, "USDJPY");
	await expect(page.getByText("3 left")).toBeVisible();
	await drag(200);
	await front(page, "GBPUSD");
	await expect(page.getByText(/^Swipe right/)).toBeHidden();

	await page.getByRole("button", { name: "Undo" }).click();
	await front(page, "USDJPY");
	await reviewed(page).click();
	await front(page, "GBPUSD");

	await card(page).getByRole("button", { name: "Chased" }).click();
	await card(page)
		.getByRole("button", { name: /^Your note/ })
		.click();
	const field = page.getByRole("textbox", { name: "Your note on GBPUSD" });
	await expect(field).toBeFocused();
	await field.fill(NOTE);
	await page.getByRole("button", { name: "Save note" }).click();

	// The trade page, and back to the same card.
	await card(page).getByRole("link", { name: "Open GBPUSD" }).click();
	await expect(page.getByRole("textbox", { name: "Your note" })).toHaveValue(
		NOTE,
	);
	await page.getByRole("link", { name: "Back to Catch up" }).click();
	await front(page, "GBPUSD");
	await expect(page.getByText("2 left")).toBeVisible();
	await reviewed(page).click();

	await front(page, "EURUSD");
	await page.getByRole("button", { name: "Later", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "You are caught up" }),
	).toBeFocused();
	await expect(
		page.getByText("2 trades reviewed, 1 kept for later."),
	).toBeVisible();
	const words = page.getByRole("list", { name: "What you said" });
	await expect(words.getByRole("listitem")).toHaveCount(1);
	await expect(words).toContainText(NOTE);
	await expect(words).toContainText("chased");

	await page.getByRole("link", { name: "Finish Wed Sep 2" }).click();
	await expect(page).toHaveURL(/\/reviews\?.*day=2026-09-02/);

	// The one for later is still in the journal, and in the next round.
	await open(page, "/home");
	await page.getByRole("link", { name: "1 trade to catch up on" }).click();
	await front(page, "EURUSD");
	await page.getByRole("link", { name: "Close Catch up" }).click();
	await expect(page).toHaveURL(/\/home/);
});

test("an answer without a connection goes out when the connection is back", async ({
	page,
	context,
}) => {
	await signUpWithTrades(page);
	await open(page, "/reviews/catch-up");
	await front(page, "USDJPY");
	await context.setOffline(true);
	await expect(page.getByText(/^Offline\./)).toBeVisible();
	await page.keyboard.press("ArrowRight");
	await front(page, "GBPUSD");
	const saved = page.waitForResponse(
		(response) =>
			response.request().method() === "POST" &&
			(response.request().postData() ?? "").includes("COMPLETE"),
	);
	await context.setOffline(false);
	expect((await saved).ok()).toBe(true);
	await expect(page.getByText(/^Offline\./)).toBeHidden();

	await open(page, "/home");
	await expect(
		page.getByRole("link", { name: "2 trades to catch up on" }),
	).toBeVisible();
});
