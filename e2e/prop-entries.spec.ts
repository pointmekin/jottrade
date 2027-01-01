import type { Page } from "@playwright/test";
import { expect, open, SeedUser, signIn, test } from "./support";

const accountOf = (page: Page, name: string) =>
	page
		.getByRole("listitem")
		.filter({ has: page.getByRole("heading", { name, exact: true }) });

async function addAccount(page: Page, name: string, isProp: boolean) {
	await page.getByRole("button", { name: "Add account" }).click();
	const form = page.getByRole("dialog", { name: "New account" });
	await form.getByPlaceholder("Exness Standard").fill(name);
	if (isProp) {
		await form.getByText("Prop challenge limits").click();
		await form.getByLabel("Starting balance").fill("50000");
	}
	await form.getByRole("button", { name: "Create account" }).click();
	await expect(form).toBeHidden();
	return accountOf(page, name);
}

async function removeAccount(page: Page, name: string, text: string) {
	await page.getByRole("button", { name: `More actions for ${name}` }).click();
	await page.getByRole("menuitem", { name: "Delete" }).click();
	const dialog = page.getByRole("alertdialog");
	await expect(dialog).toContainText(text);
	await dialog.getByRole("textbox").fill(name);
	await dialog.getByRole("button", { name: "Delete permanently" }).click();
	await expect(accountOf(page, name)).toHaveCount(0);
}

test("the fees and payouts of a prop account: add, edit, delete, and the limits off and on", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/settings/accounts");
	const plain = await addAccount(page, "Own money", false);
	const prop = await addAccount(page, "Fee test", true);
	const line = prop.getByRole("button", { name: /^Fees and payouts/ });
	await expect(
		plain.getByRole("button", { name: /^Fees and payouts/ }),
	).toHaveCount(0);
	await expect(line).toHaveAttribute("aria-expanded", "false");
	await line.click();

	const add = prop.getByRole("button", { name: "Add", exact: true });
	const amount = prop.getByLabel("Amount");
	const total = prop.getByLabel("Totals in USD");
	await add.click();
	await expect(prop.getByRole("alert")).toHaveText(
		"Enter an amount above zero.",
	);
	await prop.getByLabel("Date").fill("2099-01-01");
	await amount.fill("300");
	await add.click();
	await expect(prop.getByRole("alert")).toHaveText(
		"Choose today or an earlier day.",
	);
	await prop.getByLabel("Date").fill("2026-09-01");
	await add.dblclick();
	await expect(total).toContainText("-$300.00 USD");
	await expect(total).toContainText("-100.0%");
	await expect(prop.getByRole("button", { name: "Edit entry" })).toHaveCount(1);

	await prop.getByRole("combobox", { name: "Type" }).click();
	await page.getByRole("option", { name: "Payout" }).click();
	await amount.fill("400");
	await add.click();
	await expect(total).toContainText("+$100.00 USD");
	await expect(total).toContainText("+33.3%");

	await page.reload();
	await expect(total).toContainText("+33.3%");
	await prop.getByRole("button", { name: "Edit entry" }).first().click();
	await expect(amount).toHaveValue("400");
	await amount.fill("600");
	await prop.getByRole("button", { name: "Save" }).click();
	await expect(total).toContainText("+100.0%");

	// Settings has the narrowest column when its menu is next to the page.
	const list = prop.getByRole("region", { name: "Fees and payouts" });
	for (const width of [390, 768, 820, 1024]) {
		await page.setViewportSize({ width, height: 900 });
		expect(
			await list.evaluate((node) => node.scrollWidth - node.clientWidth),
			`${width}px`,
		).toBeLessThanOrEqual(0);
	}
	await page.setViewportSize({ width: 1280, height: 720 });

	const setBalance = async (value: string) => {
		await prop.getByRole("button", { name: "Edit Fee test" }).click();
		const form = page.getByRole("dialog", { name: "Edit account" });
		const field = form.getByLabel("Starting balance");
		if (!(await field.isVisible()))
			await form.getByText("Prop challenge limits").click();
		await field.fill(value);
		await form.getByRole("button", { name: "Save changes" }).click();
		await expect(form).toBeHidden();
	};
	await setBalance("");
	await expect(line).toHaveCount(0);
	await setBalance("50000");
	await expect(total).toContainText("+100.0%");

	await prop.getByRole("button", { name: "Delete entry" }).first().click();
	const ask = page.getByRole("alertdialog");
	await expect(ask).toContainText("Delete this payout?");
	await expect(ask).toContainText("The totals change too.");
	await ask.getByRole("button", { name: "Delete permanently" }).click();
	await expect(total).toContainText("-100.0%");

	await removeAccount(page, "Fee test", "its 1 entry in “Fees and payouts”");
	await removeAccount(page, "Own money", "0 trades");
});
