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

const SYMBOL = "E2EPLAY";
const STRATEGY = "E2E Playbook";
const OLD_RULE = "Price holds the prior day high.";
const NEW_RULE = "Price closes above the prior day high.";

test("a playbook check stays after a reload and keeps its text after a playbook edit", async ({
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
	const criterion = page.getByRole("textbox", { name: "Entry criterion 1" });
	await criterion.fill(OLD_RULE);
	await page.getByRole("button", { name: "Create Strategy" }).click();
	await expect(page.getByText(`${STRATEGY} is saved.`)).toBeVisible();

	await open(page, "/trades?period=all");
	await page.getByRole("button", { name: "Log trade" }).click();
	const form = page.getByRole("dialog", { name: "Log trade" });
	await form.getByRole("textbox", { name: "Symbol" }).fill(SYMBOL);
	await fillOpened(form, "2026-09-02T08:00");
	await form.getByLabel("Entry", { exact: true }).fill("100");
	await form.getByLabel(/^Size,/).fill("1");
	await form
		.getByRole("combobox", { name: "Strategy" })
		.selectOption({ label: STRATEGY });
	await form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();
	await expect(form).toBeHidden();
	await openTradePage(page, tradeRow(page, SYMBOL));
	await expect(page.getByRole("heading", { name: SYMBOL })).toBeVisible();
	const tradeUrl = page.url();

	await expect(
		page.getByRole("button", {
			name: "Did you follow your strategy? Not checked",
		}),
	).toBeVisible();
	const check = page.getByRole("region", { name: "Playbook check" });
	await check
		.getByRole("radiogroup", { name: OLD_RULE })
		.getByText("Followed")
		.click();
	await check.getByRole("button", { name: "Save check" }).click();
	await expect(check.getByText("You followed it")).toBeVisible();
	await page.reload();
	await expect(
		page.getByRole("button", {
			name: "Did you follow your strategy? 1 of 1 followed",
		}),
	).toBeVisible();
	await expect(check.getByText("You followed it")).toBeVisible();
	await expect(check.getByText(/1 of 1 followed/)).toBeVisible();

	await open(page, "/insights/strategies");
	await page.getByRole("button", { name: STRATEGY }).click();
	await expect(page.getByText(OLD_RULE)).toBeVisible();
	await page.getByRole("button", { name: "Edit", exact: true }).click();
	await criterion.fill(NEW_RULE);
	await page.getByRole("button", { name: "Save Changes" }).click();
	await expect(page.getByText(`${STRATEGY} is saved.`)).toBeVisible();

	await open(page, tradeUrl);
	await expect(
		page.getByRole("button", {
			name: "Did you follow your strategy? 1 of 1 followed, old rules",
		}),
	).toBeVisible();
	await expect(
		check.getByText(`Checked against ${STRATEGY} v1. The rules are now v2.`),
	).toBeVisible();
	await expect(check.getByText(OLD_RULE)).toBeVisible();
	await expect(check.getByText(NEW_RULE)).toHaveCount(0);
});
