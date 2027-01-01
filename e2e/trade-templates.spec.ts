import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import {
	expect,
	fillOpened,
	open,
	openTradePage,
	SEED_PASSWORD,
	test,
	tradeLinks,
	tradePanel,
	tradeRow,
} from "./support";

const exact = { exact: true };
const SYMBOL = "TMPLA";

/** A new user, because a default template changes each "Log trade" of an account. */
async function signUp(page: Page) {
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Template Fixture",
			email: `template-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(response.ok()).toBe(true);
}

const logTrade = (page: Page) =>
	page.getByRole("button", { name: /^Log trade/ });
const panel = (page: Page) => page.getByRole("dialog", { name: "Log trade" });
const field = (form: Locator, name: string | RegExp) =>
	form.getByLabel(name, exact);
const submit = (form: Locator) =>
	form.getByRole("button", { name: /^Log (trade|anyway)/ }).click();

async function logFirstTrade(page: Page) {
	await open(page, "/trades?period=all");
	await logTrade(page).click();
	const form = panel(page);
	await field(form, "Symbol").fill(SYMBOL);
	await fillOpened(form, "2026-09-01T08:00");
	await field(form, "Entry").fill("100");
	await form.getByLabel(/^Size,/).fill("2");
	await field(form, "Stop").fill("95");
	await form.getByText(/and note$/).click();
	await form.getByRole("textbox", { name: "Note" }).fill("First note.");
	await submit(form);
	await expect(form).toBeHidden();
	await expect(tradeLinks(page)).toHaveCount(1);
}

async function expectCopy(form: Locator) {
	await expect(field(form, "Symbol")).toHaveValue(SYMBOL);
	await expect(form.getByLabel(/^Size,/)).toHaveValue("2");
	await expect(field(form, "Entry")).toHaveValue("");
	await expect(field(form, "Stop")).toHaveValue("");
	await expect(form.getByText("First note.")).toHaveCount(0);
}

test("a copy saves nothing before Log, and never takes the place of a draft without a question", async ({
	page,
}) => {
	await signUp(page);
	await logFirstTrade(page);
	const form = panel(page);
	const row = tradeRow(page, SYMBOL);

	await test.step("a double click on the row opens one form", async () => {
		await row.hover();
		const copy = row.getByRole("button", { name: `Duplicate ${SYMBOL} trade` });
		await copy.dblclick();
		await expectCopy(form);
		await expect(tradePanel(page)).toHaveCount(0);
		await page.reload();
		await expect(row).toBeVisible();
		await expect(tradeLinks(page)).toHaveCount(1);
	});

	await test.step("the draft stays until the trader says so", async () => {
		await logTrade(page).click();
		await field(form, "Symbol").fill("TYPED");
		// No wait: the panel closes before the delayed save of the draft.
		await form.getByRole("button", { name: "Close" }).click();
		await expect(form).toBeHidden();
		await row.click();
		await tradePanel(page)
			.getByRole("button", { name: "Duplicate", exact: true })
			.click();
		await form.getByRole("button", { name: "Continue your draft" }).click();
		await expect(field(form, "Symbol")).toHaveValue("TYPED");
		await form.getByRole("button", { name: "Close" }).click();
		await expect(form).toBeHidden();
	});

	await test.step("the copy from the page is a new trade, and the first one stays the same", async () => {
		await tradePanel(page).getByRole("link", { name: "Open trade" }).click();
		await expect(page).toHaveURL(/\/trades\/\d+/);
		const facts = page.getByRole("region", { name: "The trade" });
		const before = await facts.textContent();
		await facts.getByRole("button", { name: "Duplicate" }).click();
		await form.getByRole("button", { name: "Start new" }).click();
		await expectCopy(form);
		await field(form, "Entry").fill("120");
		await submit(form);
		await expect(form).toBeHidden();
		await page.reload();
		await expect(facts).toHaveText(before ?? "");
		await open(page, "/trades?period=all");
		await expect(tradeLinks(page)).toHaveCount(2);
	});
});

for (const { width, height } of [
	{ width: 1440, height: 900 },
	{ width: 390, height: 844 },
])
	test(`a template is saved, starts each new trade, and can be renamed and deleted at ${width}px`, async ({
		page,
	}, info) => {
		test.slow();
		await page.setViewportSize({ width, height });
		await signUp(page);
		await logFirstTrade(page);
		const form = panel(page);

		await test.step("save a part of the form", async () => {
			await openTradePage(page, tradeLinks(page).first());
			await page
				.getByRole("region", { name: "The trade" })
				.getByRole("button", { name: "Duplicate" })
				.click();
			await expectCopy(form);
			await expect(
				form.getByRole("button", { name: "Start from a template" }),
			).toHaveCount(0);
			await field(form, "Entry").fill("101");
			await form.getByText(/and note$/).click();
			await form.getByRole("button", { name: "Save as template" }).click();
			const dialog = page.getByRole("dialog", { name: "Save as template" });
			await page.keyboard.press("Escape");
			await expect(dialog).toBeHidden();
			await expect(field(form, "Entry")).toHaveValue("101");
			await form.getByRole("button", { name: "Save as template" }).click();
			await dialog.getByLabel("Name").fill("Morning");
			await expect(
				dialog.getByRole("checkbox", { name: "Entry" }),
			).not.toBeChecked();
			await dialog
				.getByRole("checkbox", { name: /^Start each new trade in/ })
				.check();
			await page.screenshot({ path: info.outputPath("save.png") });
			await dialog.getByRole("button", { name: "Save template" }).click();
			await expect(dialog).toBeHidden();
			await expect(field(form, "Entry")).toHaveValue("101");
			await submit(form);
			await expect(form).toBeHidden();
		});

		await test.step("the default starts the next trade, and makes no draft", async () => {
			await open(page, "/trades?period=all");
			await expect(tradeLinks(page)).toHaveCount(2);
			await logTrade(page).click();
			await expect(
				form.getByRole("button", { name: "Template: Morning" }),
			).toBeVisible();
			await expectCopy(form);
			await page.screenshot({ path: info.outputPath("default.png") });
			await form.getByRole("button", { name: "Cancel" }).click();
			await expect(form).toBeHidden();
			await expect(logTrade(page)).toHaveAccessibleName("Log trade");
		});

		await test.step("the default leaves a draft alone", async () => {
			await logTrade(page).click();
			await field(form, "Symbol").fill("TYPED");
			await page.reload();
			await logTrade(page).click();
			await expect(field(form, "Symbol")).toHaveValue("TYPED");
			await form.getByRole("button", { name: "Start from a template" }).click();
			await page.getByRole("menuitem", { name: /Morning/ }).click();
			await expect(form.getByRole("alert")).toContainText(
				"“Morning” replaces the symbol in this form.",
			);
			await form.getByRole("button", { name: "Keep mine" }).click();
			await expect(field(form, "Symbol")).toHaveValue("TYPED");
		});

		await test.step("rename and delete", async () => {
			await open(page, "/settings/templates");
			await page.getByRole("button", { name: "Rename Morning" }).click();
			const rename = page.getByRole("form", { name: "Rename Morning" });
			await rename.getByLabel("Name").fill("London open");
			await rename.getByRole("button", { name: "Save name" }).click();
			await expect(rename).toBeHidden();
			await page.screenshot({ path: info.outputPath("settings.png") });
			await page.getByRole("button", { name: "Delete London open" }).click();
			await page.getByRole("button", { name: "Delete template" }).click();
			await expect(page.getByText(/^No templates yet/)).toBeVisible();
			await open(page, "/trades?period=all");
			await expect(tradeLinks(page)).toHaveCount(2);
		});
	});

test("a template with an archived strategy starts without it, and says so", async ({
	page,
}) => {
	await signUp(page);
	await open(page, "/insights/strategies");
	await page.getByRole("button", { name: /^(New|Create a) strategy$/ }).click();
	await page.getByPlaceholder("e.g. Breakout").fill("Old range");
	await page.getByRole("button", { name: "Create Strategy" }).click();
	await expect(page.getByText("Old range is saved.")).toBeVisible();

	await open(page, "/trades?period=all");
	await logTrade(page).click();
	const form = panel(page);
	await field(form, "Symbol").fill(SYMBOL);
	await form
		.getByRole("combobox", { name: "Strategy" })
		.selectOption({ label: "Old range" });
	await form.getByText(/and note$/).click();
	await form.getByRole("button", { name: "Save as template" }).click();
	const dialog = page.getByRole("dialog", { name: "Save as template" });
	await dialog.getByLabel("Name").fill("Range");
	// Two fast presses of Enter make one template.
	await dialog.getByLabel("Name").press("Enter");
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await form.getByRole("button", { name: "Discard draft" }).click();
	await form.getByRole("button", { name: "Discard", exact: true }).click();

	await open(page, "/insights/strategies");
	await page
		.getByRole("button", { name: /Old range/ })
		.first()
		.click();
	await page.getByRole("button", { name: "Edit", exact: true }).click();
	await page.getByRole("button", { name: "Archive", exact: true }).click();
	await expect(
		page.getByRole("heading", { name: "Old range Archived" }),
	).toBeVisible();
	await open(page, "/trades?period=all");
	await logTrade(page).click();
	await form.getByRole("button", { name: "Start from a template" }).click();
	await expect(page.getByRole("menuitem", { name: /Range/ })).toHaveCount(1);
	await page.getByRole("menuitem", { name: /Range/ }).click();
	await expect(field(form, "Symbol")).toHaveValue(SYMBOL);
	await expect(
		form.getByText(
			"“Old range” is archived, so this trade starts without a strategy.",
		),
	).toBeVisible();
});
