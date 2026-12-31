import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
	FIRST_FILLS,
	flexQuery,
	type InventedFill,
	NEXT_FILLS,
	OTHER_ROWS,
} from "../src/test/ibkr-fixture";
import { DOTS, recordAmounts, setHidden, settle } from "./hidden-amounts";
import {
	expect,
	open,
	openCsvImport,
	SEED_PASSWORD,
	test,
	tradeRow,
} from "./support";

async function signUp(page: Page) {
	const response = await page.request.post("/api/auth/sign-up/email", {
		data: {
			name: "Fill Reader",
			email: `fills-${randomUUID()}@jottrade.test`,
			password: SEED_PASSWORD,
		},
	});
	expect(response.ok(), "sign up").toBe(true);
}

async function chooseFills(page: Page, name: string, fills: InventedFill[]) {
	const dialog = await openCsvImport(page);
	await dialog.getByRole("checkbox", { name: /I confirm/ }).check();
	await dialog.locator('input[type="file"]').setInputFiles({
		name,
		mimeType: "text/csv",
		buffer: Buffer.from(flexQuery(fills)),
	});
	await expect(
		dialog.getByRole("form", { name: "Interactive Brokers Flex Query" }),
	).toBeVisible();
	return dialog;
}
const checkTrades = (dialog: ReturnType<Page["getByRole"]>) =>
	dialog.getByRole("button", { name: "Check the trades" }).click();

test("a Flex Query imports, and the next one closes the open positions", async ({
	page,
}) => {
	// Three imports and an undo take longer than one default test.
	test.slow();
	await signUp(page);
	await open(page, "/trades?period=all");
	const first = await chooseFills(page, "first.csv", [
		...FIRST_FILLS,
		...OTHER_ROWS,
	]);
	await expect(first.getByLabel(/Time zone/)).toHaveValue("America/New_York");
	await expect(first.getByText(/1 fill of an option/)).toBeVisible();
	await checkTrades(first);
	await expect(first.getByText(/4 insert/)).toBeVisible();
	await first.getByRole("button", { name: "Apply import" }).click();
	await expect(first).toBeHidden();
	await expect(tradeRow(page, "CHRL")).toHaveCount(2);
	await expect(tradeRow(page, "BRVO")).toContainText("-$47.10");
	await expect(tradeRow(page, "ALFA")).toContainText(
		"Partly closed, 60.0 of 100.0 open",
	);
	await expect(page.getByText(/possible partial close/)).toHaveCount(0);

	const second = await chooseFills(page, "second.csv", [
		...FIRST_FILLS,
		...NEXT_FILLS,
	]);
	await checkTrades(second);
	await expect(second.getByText(/2 duplicate/)).toBeVisible();
	await expect(second.getByText(/2 correct/)).toBeVisible();
	await second.getByRole("button", { name: "Apply import" }).click();
	await expect(second).toBeHidden();
	await expect(tradeRow(page, "ALFA")).toContainText("+$797.80");

	await open(page, "/settings/data");
	await page
		.getByRole("listitem")
		.filter({ hasText: "second.csv" })
		.getByRole("button", { name: "Details and undo" })
		.click();
	await page
		.getByRole("button", { name: "Preview selected batch undo" })
		.click();
	await page
		.getByRole("button", { name: "Undo eligible records in this batch" })
		.click();
	await expect(page.getByText(/second\.csv · trades · undone/)).toBeVisible();
	await open(page, "/trades?period=all");
	await expect(tradeRow(page, "ALFA")).toContainText(
		"Partly closed, 60.0 of 100.0 open",
	);
});

test("a sale without a purchase waits for an answer", async ({ page }) => {
	await signUp(page);
	await open(page, "/trades?period=all");
	const dialog = await chooseFills(page, "sale.csv", [
		{ ...FIRST_FILLS[2], effect: "", result: "0" },
	]);
	await checkTrades(dialog);
	await expect(
		dialog.getByText(/This file sells more ALFA than JotTrade knows/),
	).toBeVisible();
	const apply = dialog.getByRole("button", { name: "Apply import" });
	await expect(apply).toBeDisabled();
	await dialog
		.getByRole("combobox", { name: /Decision/ })
		.selectOption({ label: "It is a short: add it" });
	await apply.click();
	await expect(dialog).toBeHidden();
	await expect(tradeRow(page, "ALFA")).toHaveCount(1);
});

test.describe("on a phone", () => {
	test.use({ viewport: { width: 390, height: 844 } });
	test("the step of the fills fits, and hides the amounts", async ({
		page,
	}) => {
		await signUp(page);
		await recordAmounts(page);
		await open(page, "/trades");
		await settle(page);
		await setHidden(page, true);
		await page.reload();
		const dialog = await chooseFills(page, "phone.csv", FIRST_FILLS);
		await expect(dialog.getByText(new RegExp(DOTS)).first()).toBeVisible();
		await expect(dialog.getByText(/47\.10|349\.90/)).toHaveCount(0);
		const extraWidth = await dialog.evaluate(
			(element) => element.scrollWidth - element.clientWidth,
		);
		expect(extraWidth).toBe(0);
	});
});
