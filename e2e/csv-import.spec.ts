import type { Page } from "@playwright/test";
import {
	amountsSeen,
	DOTS,
	recordAmounts,
	setHidden,
	settle,
	signUpWithEverything,
} from "./hidden-amounts";
import {
	expect,
	open,
	openCsvImport,
	SeedUser,
	signIn,
	test,
	tradeRow,
} from "./support";

// Invented rows. No broker made this file.
const CSV = [
	"Account report;;;;;;;",
	"",
	"Instrument;Direction;Volume;Open date;Open price;Close date;Close price;Profit",
	"NZDUSD;long;0,10;03/04/2026 09:00;0,5851;03/04/2026 10:00;0,5901;50,00",
	"USDCHF;short;0,20;04/04/2026 09:00;0,8812;04/04/2026 10:00;0,8832;-45,25",
	"Total;;;;;;;4,75",
].join("\n");

// The tests share an account and run at the same time, so this file has its own name, columns and trades.
const PHONE_CSV = CSV.replace("Instrument", "Market")
	.replace("NZDUSD", "AUDCHF")
	.replace("USDCHF", "EURNZD");

async function chooseCsv(page: Page, csv = CSV, name = "broker.csv") {
	const dialog = await openCsvImport(page);
	await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
	await dialog.locator('input[type="file"]').setInputFiles({
		name,
		mimeType: "text/csv",
		buffer: Buffer.from(csv),
	});
	await expect(
		dialog.getByRole("form", { name: "Match the columns" }),
	).toBeVisible();
	return dialog;
}

test("a CSV from another broker imports after its columns are matched", async ({
	page,
}) => {
	// Two imports, an undo in Settings and a rename take longer than one default test.
	test.slow();
	await signIn(page, SeedUser.Erin);
	await open(page, "/trades?period=all");
	const dialog = await chooseCsv(page);
	const check = dialog.getByRole("button", { name: "Check the trades" });
	await expect(
		dialog.getByText("Still needed: Time zone, Order of the date."),
	).toBeVisible();
	await expect(check).toBeDisabled();
	await dialog
		.getByLabel(/Time zone of the file/)
		.selectOption("Europe/Berlin");
	await dialog.getByLabel(/What is 03\/04\/2026/).selectOption("3 April 2026");
	await expect(dialog.getByText("+$50.00")).toBeVisible();
	await dialog.getByLabel("Save this matching as").fill("Invented broker");
	await check.click();
	await expect(
		dialog.getByText("The rows add up to the total in the file, +$4.75."),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Apply import" }).click();
	await expect(dialog).toBeHidden();
	await expect(tradeRow(page, "NZDUSD")).toHaveCount(1);
	await expect(tradeRow(page, "USDCHF")).toHaveCount(1);

	const second = await chooseCsv(page);
	await expect(
		second.getByText(
			/your matching “Invented broker”, with times in Europe\/Berlin/,
		),
	).toBeVisible();
	await second.getByRole("button", { name: "Check the trades" }).click();
	await expect(
		second.getByText("3 source records · 2 duplicate · 1 exclude"),
	).toBeVisible();
	await second.getByRole("button", { name: "Apply import" }).click();
	await expect(second).toBeHidden();
	await expect(tradeRow(page, "NZDUSD")).toHaveCount(1);

	await open(page, "/settings/data");
	const saved = page.getByRole("region", { name: "Saved matchings" });
	await saved.getByRole("button", { name: "Rename Invented broker" }).click();
	await saved.getByLabel("New name of Invented broker").fill("Other name");
	await saved.getByRole("button", { name: "Save name" }).click();
	await expect(
		saved.getByRole("button", { name: "Rename Other name" }),
	).toBeVisible();
	await saved.getByRole("button", { name: "Delete Other name" }).click();
	await expect(saved.getByText(/No saved matchings/)).toBeVisible();

	await page
		.getByRole("listitem")
		.filter({ hasText: "broker.csv" })
		.last()
		.getByRole("button", { name: "Details and undo" })
		.click();
	await page
		.getByRole("button", { name: "Preview selected batch undo" })
		.click();
	await page
		.getByRole("button", { name: "Undo eligible records in this batch" })
		.click();
	await expect(page.getByText(/broker\.csv · trades · undone/)).toBeVisible();
	await open(page, "/trades?period=all");
	await expect(tradeRow(page, "NZDUSD")).toHaveCount(0);
});

test("an import shows no amount that JotTrade reads while the amounts are hidden", async ({
	page,
}) => {
	test.slow();
	await signUpWithEverything(page);
	await recordAmounts(page);
	await open(page, "/trades?period=all");
	await settle(page);
	await setHidden(page, true);
	await page.reload();
	await settle(page);
	const dialog = await chooseCsv(page);
	await dialog.getByLabel(/Time zone of the file/).selectOption("UTC");
	await dialog.getByLabel(/What is 03\/04\/2026/).selectOption("3 April 2026");
	await expect(dialog.getByText("50,00, -45,25")).toBeVisible();
	await expect(dialog.getByText(`+${DOTS}`, { exact: true })).toBeVisible();
	await dialog.getByRole("button", { name: "Check the trades" }).click();
	await expect(
		dialog.getByText(`The rows add up to the total in the file, +${DOTS}.`),
	).toBeVisible();
	await expect(dialog.getByText(`Row 4: NZDUSD, +${DOTS}`)).toBeVisible();
	await dialog.getByRole("button", { name: "Apply import" }).click();
	await expect(dialog).toBeHidden();
	await expect(
		page.getByText(`Import applied. Account change +${DOTS} USD.`),
	).toBeVisible();
	await page.getByRole("button", { name: "See or undo" }).click();
	await expect(
		page.getByText(`Applied account change ${DOTS} USD`),
	).toBeVisible();
	expect(await amountsSeen(page)).toEqual([]);
});

test.describe("on a phone, with the keyboard", () => {
	test.use({ viewport: { width: 390, height: 844 } });
	test("the columns are matched without a pointer", async ({ page }) => {
		await signIn(page, SeedUser.Erin);
		await open(page, "/trades");
		const dialog = await chooseCsv(page, PHONE_CSV, "phone.csv");
		const zone = dialog.getByLabel(/Time zone of the file/);
		await zone.focus();
		await page.keyboard.type("UTC");
		await expect(zone).toHaveValue("UTC");
		await page.keyboard.press("Tab");
		const order = dialog.getByLabel(/What is 03\/04\/2026/);
		await expect(order).toBeFocused();
		await page.keyboard.type("3 A");
		await expect(order).toHaveValue("day");
		const check = dialog.getByRole("button", { name: "Check the trades" });
		await dialog.getByLabel("Save this matching as").focus();
		await page.keyboard.press("Tab");
		await page.keyboard.press("Tab");
		await expect(check).toBeFocused();
		await expect(check).toBeInViewport();
		const extraWidth = await dialog.evaluate(
			(element) => element.scrollWidth - element.clientWidth,
		);
		expect(extraWidth).toBe(0);
		await page.keyboard.press("Enter");
		await expect(
			dialog.getByRole("button", { name: "Apply import" }),
		).toBeEnabled();
	});
});
