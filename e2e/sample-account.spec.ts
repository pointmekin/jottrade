import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, open, SEED_PASSWORD, test } from "./support";

const NOTICE = "These are sample trades.";
const notice = (page: Page) =>
	page.getByRole("region", { name: "Sample account" });

/** A new user, because the sample changes the accounts that other specs read. */
async function signUp(page: Page) {
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Sample Fixture",
			email: `sample-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(response.ok()).toBe(true);
}

async function remove(page: Page) {
	await notice(page).getByRole("button", { name: "Remove" }).click();
	const question = page.getByRole("alertdialog", {
		name: "Remove the sample trades?",
	});
	await question.getByRole("button", { name: "Remove sample" }).click();
	await expect(question).toBeHidden();
	await expect(notice(page)).toBeHidden();
}

test("a new user fills the journal with one press, and removes the sample", async ({
	page,
}) => {
	// It opens each page of the app.
	test.slow();
	await signUp(page);
	await open(page, "/home");
	const checklist = page.getByRole("region", {
		name: "Get to your first review",
	});
	await expect(checklist).toBeVisible();
	await checklist
		.getByRole("button", { name: "Look around with a sample account" })
		.click();

	await expect(notice(page)).toContainText(NOTICE);
	await expect(checklist).toBeHidden();
	await expect(
		page.getByRole("link", { name: /^Review \d+ trades/ }),
	).toBeVisible();

	await open(page, "/trades?period=all");
	await expect(notice(page)).toBeVisible();
	await expect(page.locator("[data-trade-link]").first()).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Import", exact: true }),
	).toBeHidden();
	await expect(
		page.getByText(/^To import trades or connect a broker/),
	).toBeVisible();

	for (const path of [
		"/calendar",
		"/insights",
		"/reviews",
		"/settings/brokers",
	])
		await test.step(path, async () => {
			await open(page, path);
			await expect(notice(page)).toContainText(NOTICE);
		});
	await expect(
		page.getByRole("button", { name: /^Connect (Exness|Binance)/ }),
	).toHaveCount(0);
	await open(page, "/reviews/catch-up");
	await expect(notice(page)).toBeVisible();

	await open(page, "/home");
	await remove(page);
	await expect(checklist).toBeVisible();
	await expect(page.locator("h1")).toHaveText("Home");
});

test("a trader opens the sample from Settings and removes it there", async ({
	page,
}) => {
	await signUp(page);
	await open(page, "/settings/accounts");
	await page
		.getByRole("button", { name: "Look around with a sample account" })
		.click();
	await expect(page).toHaveURL(/\/home/);
	await expect(notice(page)).toBeVisible();

	await open(page, "/settings/accounts");
	await expect(page.getByText("Sample trades", { exact: true })).toBeVisible();
	await remove(page);
});
