import { expect, open, SeedUser, signIn, test } from "./support";

test("switching the account changes the journal and stays after a reload", async ({
	page,
}) => {
	await signIn(page, SeedUser.Alice);
	await open(page, "/trades?period=all");
	const switcher = page.getByRole("button", { name: /Main USD/ });
	await expect(switcher).toBeVisible();
	await expect(page.getByRole("link", { name: /AAPL/ }).first()).toBeVisible();

	await switcher.click();
	await page.getByRole("menuitem", { name: /^EUR Swing/ }).click();

	await expect(page.getByRole("button", { name: /EUR Swing/ })).toBeVisible();
	await expect(
		page.getByRole("link", { name: /EURGBP/ }).first(),
	).toBeVisible();
	await expect(page.getByRole("link", { name: /AAPL/ })).toHaveCount(0);

	await page.reload();
	await expect(page.getByRole("button", { name: /EUR Swing/ })).toBeVisible();
	await expect(
		page.getByRole("link", { name: /EURGBP/ }).first(),
	).toBeVisible();
	await expect(page.getByRole("link", { name: /AAPL/ })).toHaveCount(0);
});

test("the currency is fixed after a deposit, and a wrong choice can be corrected", async ({
	page,
}) => {
	await signIn(page, SeedUser.Sam);
	await open(page, "/settings/accounts");
	await page.getByRole("button", { name: "Add account" }).click();
	const create = page.getByRole("dialog", { name: "New account" });
	await create.getByPlaceholder("Exness Standard").fill("Wrong currency");
	await create.getByRole("combobox", { name: "Account currency" }).click();
	await page.getByRole("option", { name: "EUR" }).click();
	await create.getByRole("button", { name: "Create account" }).click();

	const account = page
		.getByRole("listitem")
		.filter({ has: page.getByRole("heading", { name: "Wrong currency" }) });
	const edit = page.getByRole("dialog", { name: "Edit account" });
	const currency = edit.getByRole("combobox", { name: "Account currency" });
	const openEdit = () =>
		account.getByRole("button", { name: "Edit Wrong currency" }).click();
	await openEdit();
	await expect(currency).toBeEnabled();
	await edit.getByRole("button", { name: "Cancel" }).click();

	await account.getByRole("button", { name: /adjustments of/ }).click();
	await account.getByLabel("Amount (EUR)").fill("500");
	await account.getByRole("button", { name: /^(Add|Save|Record)/ }).click();
	await expect(account).toContainText("€500.00");

	await openEdit();
	await expect(edit).toContainText("This account has 1 deposit in EUR");
	await expect(currency).toBeDisabled();
	await edit.getByRole("button", { name: "Correct a wrong currency" }).click();
	const ask = page.getByRole("alertdialog");
	await ask.getByRole("combobox").click();
	await page.getByRole("option", { name: "GBP" }).click();
	await expect(ask).toContainText("for 1 deposit: €500.00 becomes £500.00.");
	await ask.getByRole("button", { name: "Change only the name" }).click();
	await expect(edit).toContainText("This account has 1 deposit in GBP");
	await edit.getByRole("button", { name: "Save changes" }).click();
	await expect(account).toContainText("£500.00");
	await expect(account).not.toContainText("€");

	await account
		.getByRole("button", { name: "More actions for Wrong currency" })
		.click();
	await page.getByRole("menuitem", { name: "Delete" }).click();
	const remove = page.getByRole("alertdialog");
	await remove.getByRole("textbox").fill("Wrong currency");
	await remove.getByRole("button", { name: "Delete permanently" }).click();
	await expect(account).toHaveCount(0);
});
